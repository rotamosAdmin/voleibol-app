import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerMisEquiposEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEntrenadorDePrueba(): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`entrenador-${randomUUID()}@test.local`, { rol: 'entrenador' })
  limpieza.usuario(usuarioId)
  return usuarioId
}

async function crearEquipoDePrueba(
  opciones: {
    entrenadorPrincipalId?: string
    entrenadorSecundarioId?: string
    categoria?: string
    genero?: string
    tipoLiga?: string
  } = {}
): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({
    id,
    nombre: `Equipo de prueba ${id}`,
    entrenador_principal_id: opciones.entrenadorPrincipalId ?? null,
    entrenador_secundario_id: opciones.entrenadorSecundarioId ?? null,
    categoria: opciones.categoria ?? null,
    genero: opciones.genero ?? null,
    tipo_liga: opciones.tipoLiga ?? null,
  })
  limpieza.equipo(id)
  return id
}

async function darDeAltaDeportistaDePrueba(equipoId: string, opciones: { fechaBaja?: string } = {}): Promise<void> {
  const usuarioId = await crearPerfilDePrueba(`deportista-${randomUUID()}@test.local`, { rol: 'deportista' })
  limpieza.usuario(usuarioId)
  const { data: usuario } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  const { error } = await admin.from('equipo_deportistas').insert({
    persona_id: usuario!.persona_id,
    equipo_id: equipoId,
    fecha_alta: opciones.fechaBaja ? '2019-01-01' : undefined,
    fecha_baja: opciones.fechaBaja ?? null,
  })
  if (error) throw new Error(`No se pudo dar de alta al deportista de prueba: ${error.message}`)
}

describe('obtenerMisEquiposEntrenador', () => {
  it('devuelve los equipos donde es principal o secundario, con categoría/género/tipo de liga y roster activo', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const otroEntrenadorId = await crearEntrenadorDePrueba()
    const comoPrincipal = await crearEquipoDePrueba({
      entrenadorPrincipalId: entrenadorId,
      categoria: 'cadete',
      genero: 'femenino',
      tipoLiga: 'federado',
    })
    const comoSecundario = await crearEquipoDePrueba({ entrenadorSecundarioId: entrenadorId })
    await crearEquipoDePrueba({ entrenadorPrincipalId: otroEntrenadorId })

    await darDeAltaDeportistaDePrueba(comoPrincipal)
    await darDeAltaDeportistaDePrueba(comoPrincipal)
    await darDeAltaDeportistaDePrueba(comoPrincipal, { fechaBaja: '2020-01-01' })

    const equipos = await obtenerMisEquiposEntrenador(entrenadorId)

    expect(equipos.map((e) => e.id).sort()).toEqual([comoPrincipal, comoSecundario].sort())

    const principal = equipos.find((e) => e.id === comoPrincipal)!
    expect(principal.categoria).toBe('cadete')
    expect(principal.genero).toBe('femenino')
    expect(principal.tipoLiga).toBe('federado')
    // Solo cuenta el roster activo (2 altas), no la baja.
    expect(principal.deportistasActivos).toBe(2)

    const secundario = equipos.find((e) => e.id === comoSecundario)!
    expect(secundario.deportistasActivos).toBe(0)
  })

  it('sin equipos, devuelve un array vacío', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    expect(await obtenerMisEquiposEntrenador(entrenadorId)).toEqual([])
  })
})

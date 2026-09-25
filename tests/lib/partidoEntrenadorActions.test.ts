import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { crearPartido, type DatosPartido } from '@/app/admin/temporadas/actions'
import { actualizarBalonesEntregados, actualizarDevolucionBalones } from '@/app/entrenador/partido/[id]/actions'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Issue #347 (Fase 5 del análisis #239): balones del club (docs/DATABASE.md:
// solo tienen sentido con `es_local = true`, un visitante no los gestiona) —
// mismo criterio de comprobación explícita en código que
// app/entrenador/sesion/[id]/actions.ts (techdebt #171: la conexión pg no
// hereda RLS), replicando la policy "Entrenador actualiza su partido o admin
// todos" (entrenador_id = app_current_user_id()).
const CANCHA_SEED_ID = '00000000-0000-0000-0000-000000000002'

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return data.id as string
}

async function crearEquipoDePrueba(): Promise<string> {
  const nombre = `Equipo de prueba ${randomUUID()}`
  const { data, error } = await admin.from('equipos').insert({ nombre }).select('id').single()
  if (error || !data) throw new Error(`No se pudo crear el equipo de prueba: ${error?.message}`)
  return limpieza.equipo(data.id as string)
}

async function crearPartidoDePrueba(
  equipoId: string,
  entrenadorId: string | null,
  overrides: Partial<DatosPartido> = {}
): Promise<string> {
  const datos: DatosPartido = {
    equipoId,
    rival: `Rival de prueba ${randomUUID()}`,
    fechaHoraISO: '2030-10-05T18:00:00+02:00',
    esLocal: true,
    canchaId: CANCHA_SEED_ID,
    lugar: null,
    direccion: null,
    jornada: 'Jornada 3',
    competicion: 'Liga autonómica',
    entrenadorId,
    ...overrides,
  }
  const resultado = await accionComo('admin', () => crearPartido(datos))
  if (!resultado.ok) throw new Error('No se pudo crear el partido de prueba: ' + resultado.error)

  const { data: evento } = await admin.from('eventos').select('id').eq('equipo_id', equipoId).single()
  const { data: partido } = await admin.from('partidos').select('id').eq('evento_id', evento!.id).single()
  return partido!.id as string
}

describe('actualizarBalonesEntregados', () => {
  it('el entrenador del partido puede actualizar los balones entregados (partido local)', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const equipoId = await crearEquipoDePrueba()
    const partidoId = await crearPartidoDePrueba(equipoId, idPrincipal)

    const resultado = await accionComo('entrenadorPrincipal', () => actualizarBalonesEntregados(partidoId, 6))
    expect(resultado).toEqual({ ok: true })

    const { data } = await admin.from('partidos').select('balones_entregados').eq('id', partidoId).single()
    expect(data?.balones_entregados).toBe(6)
  })

  it('un entrenador ajeno NO puede actualizar los balones', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const equipoId = await crearEquipoDePrueba()
    const partidoId = await crearPartidoDePrueba(equipoId, idPrincipal)

    const resultado = await accionComo('entrenadorAjeno', () => actualizarBalonesEntregados(partidoId, 6))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/permiso/i)
  })

  it('en un partido de visitante, ni siquiera su propio entrenador puede tocar los balones', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const equipoId = await crearEquipoDePrueba()
    const partidoId = await crearPartidoDePrueba(equipoId, idPrincipal, {
      esLocal: false,
      canchaId: null,
      lugar: 'Pabellón del rival',
    })

    const resultado = await accionComo('entrenadorPrincipal', () => actualizarBalonesEntregados(partidoId, 6))
    expect(resultado.ok).toBe(false)
  })

  it('en un partido cancelado, ya no se pueden tocar los balones', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const equipoId = await crearEquipoDePrueba()
    const partidoId = await crearPartidoDePrueba(equipoId, idPrincipal)
    await admin.from('partidos').update({ estado: 'cancelado' }).eq('id', partidoId)

    const resultado = await accionComo('entrenadorPrincipal', () => actualizarBalonesEntregados(partidoId, 6))
    expect(resultado.ok).toBe(false)
  })
})

describe('actualizarDevolucionBalones', () => {
  it('marcar que no todos se han devuelto guarda el número de no devueltos', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const equipoId = await crearEquipoDePrueba()
    const partidoId = await crearPartidoDePrueba(equipoId, idPrincipal)

    const resultado = await accionComo('entrenadorPrincipal', () => actualizarDevolucionBalones(partidoId, false, 2))
    expect(resultado).toEqual({ ok: true })

    const { data } = await admin.from('partidos').select('todos_devueltos, balones_no_devueltos').eq('id', partidoId).single()
    expect(data?.todos_devueltos).toBe(false)
    expect(data?.balones_no_devueltos).toBe(2)
  })

  it('volver a marcar "todos devueltos" limpia el número de no devueltos a 0', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const equipoId = await crearEquipoDePrueba()
    const partidoId = await crearPartidoDePrueba(equipoId, idPrincipal)
    await admin.from('partidos').update({ todos_devueltos: false, balones_no_devueltos: 2 }).eq('id', partidoId)

    const resultado = await accionComo('entrenadorPrincipal', () => actualizarDevolucionBalones(partidoId, true, 0))
    expect(resultado).toEqual({ ok: true })

    const { data } = await admin.from('partidos').select('todos_devueltos, balones_no_devueltos').eq('id', partidoId).single()
    expect(data?.todos_devueltos).toBe(true)
    expect(data?.balones_no_devueltos).toBe(0)
  })
})

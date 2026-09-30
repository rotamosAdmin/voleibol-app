import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerMisEquiposEntrenador, obtenerDetalleEquipoEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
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

async function crearCompeticionDePrueba(equipoId: string, grupo: string | null, proveedorCode: string): Promise<void> {
  const { data: proveedor } = await admin.from('proveedores_competicion').select('id').eq('code', proveedorCode).single()
  const { data, error } = await admin
    .from('competiciones')
    .insert({ equipo_id: equipoId, proveedor_id: proveedor!.id, external_id: `${proveedorCode}-${randomUUID()}`, grupo })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la competición de prueba: ${error?.message}`)
  limpieza.competicion(data.id as string)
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

  // Issue #529: grupo y escudo para la tarjeta "Mis equipos", mismo criterio que obtenerMiEquipoDeportista.
  it('devuelve el grupo de la competición enlazada (priorizando una con grupo) y el escudo del proxy del proveedor', async () => {
    const original = process.env.FMVB_CLUB_ID
    process.env.FMVB_CLUB_ID = '21'
    try {
      const entrenadorId = await crearEntrenadorDePrueba()
      const conCompeticion = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
      const sinCompeticion = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
      await crearCompeticionDePrueba(conCompeticion, null, 'manual')
      await crearCompeticionDePrueba(conCompeticion, 'Grupo A', 'fmvb')
      await darDeAltaDeportistaDePrueba(conCompeticion)

      const equipos = await obtenerMisEquiposEntrenador(entrenadorId)
      const { data: club } = await admin.from('clubes').select('escudo_url').single()

      const con = equipos.find((e) => e.id === conCompeticion)!
      expect(con.grupo).toBe('Grupo A')
      expect(con.escudoUrl).toBe('/api/escudos/fmvb/21')
      // El lateral de competiciones no debe multiplicar el conteo del roster.
      expect(con.deportistasActivos).toBe(1)

      const sin = equipos.find((e) => e.id === sinCompeticion)!
      expect(sin.grupo).toBeNull()
      expect(sin.escudoUrl).toBe(club!.escudo_url)
    } finally {
      if (original === undefined) delete process.env.FMVB_CLUB_ID
      else process.env.FMVB_CLUB_ID = original
    }
  })
})

describe('obtenerDetalleEquipoEntrenador', () => {
  it('devuelve el detalle (jugadoras, ninguna marcada como "yo") de un equipo propio', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorSecundarioId: entrenadorId })
    await darDeAltaDeportistaDePrueba(equipoId)

    const detalle = await obtenerDetalleEquipoEntrenador(entrenadorId, equipoId)

    expect(detalle!.id).toBe(equipoId)
    expect(detalle!.jugadores).toHaveLength(1)
    expect(detalle!.jugadores[0].esYo).toBe(false)
  })

  it('devuelve null para un equipo ajeno o un id mal formado', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const otroEntrenadorId = await crearEntrenadorDePrueba()
    const ajeno = await crearEquipoDePrueba({ entrenadorPrincipalId: otroEntrenadorId })

    expect(await obtenerDetalleEquipoEntrenador(entrenadorId, ajeno)).toBeNull()
    expect(await obtenerDetalleEquipoEntrenador(entrenadorId, 'no-es-un-uuid')).toBeNull()
  })
})

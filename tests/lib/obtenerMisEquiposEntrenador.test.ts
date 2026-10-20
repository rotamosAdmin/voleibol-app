import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerMisEquiposEntrenador, obtenerDetalleEquipoEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza, borrarFamiliaDePrueba } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { obtenerMiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'
import { calcularEdad } from '@/lib/fechaNacimiento'
import { ZONA_HORARIA_POR_DEFECTO, fechaHoyEnZonaClub } from '@/lib/zonaHoraria'

// Hoy en la zona del club de prueba.
const HOY_CLUB = fechaHoyEnZonaClub(ZONA_HORARIA_POR_DEFECTO).fechaISO

const limpieza = registroDeLimpieza()
// Borrar sus personas solo arrastra familia_tutores/familiares_deportista
// (cascada), no la familia — se borra aparte, con su auditoría.
const familias: string[] = []
afterAll(async () => {
  await limpieza.limpiar()
  for (const id of familias) await borrarFamiliaDePrueba(id)
})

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

async function darDeAltaDeportistaDePrueba(equipoId: string, opciones: { fechaBaja?: string } = {}): Promise<string> {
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
  return usuario!.persona_id as string
}

/** Familia del deportista con un tutor por teléfono (`null` = tutor sin teléfono). */
async function crearFamiliaDePrueba(
  deportistaPersonaId: string,
  tutores: { telefono: string | null; fechaBaja?: string }[],
  opciones: { activa?: boolean } = {}
): Promise<void> {
  await conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ id: string }>('insert into familias (activo) values ($1) returning id', [
      opciones.activa ?? true,
    ])
    familias.push(rows[0].id)
    await client.query('insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2)', [
      rows[0].id,
      deportistaPersonaId,
    ])
    for (const tutor of tutores) {
      const { rows: persona } = await client.query<{ id: string }>(
        `insert into personas (nombre_pila, primer_apellido, telefono, email, direccion, fecha_baja)
         values ($1, '', $2, 'tutor@test.local', 'Calle Falsa 1', $3) returning id`,
        [`Tutor ${randomUUID()}`, tutor.telefono, tutor.fechaBaja ?? null]
      )
      limpieza.persona(persona[0].id)
      await client.query('insert into familia_tutores (familia_id, persona_id) values ($1, $2)', [rows[0].id, persona[0].id])
    }
  })
}

async function fijarFechaNacimiento(personaId: string, fechaISO: string, soloAnio = false): Promise<void> {
  await conTransaccionPropietario(async (client) => {
    await client.query('update personas set fecha_nacimiento = $2, fecha_nacimiento_solo_anio = $3 where id = $1', [
      personaId,
      fechaISO,
      soloAnio,
    ])
  })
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
  // Feature #751: el id del club de FMVB sale de la temporada del equipo (la activa).
  it('devuelve el grupo de la competición enlazada (priorizando una con grupo) y el escudo del proxy del proveedor', async () => {
    await limpieza.organizador('fmvb', { clubId: '21' })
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
  })

  it('sin el id del club de FMVB en la temporada del equipo, el escudo es el respaldo manual', async () => {
    await limpieza.organizador('fmvb', { clubId: '' })
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    await crearCompeticionDePrueba(equipoId, 'Grupo A', 'fmvb')

    const [equipo] = await obtenerMisEquiposEntrenador(entrenadorId)
    const { data: club } = await admin.from('clubes').select('escudo_url').single()

    expect(equipo.escudoUrl).toBe(club!.escudo_url)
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

// Feature #605: edad y teléfono del tutor de las jugadoras de sus equipos.
describe('obtenerDetalleEquipoEntrenador — contacto (feature #605)', () => {
  it('añade la edad y los teléfonos de los tutores activos, sin ningún otro dato personal', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    const conTutores = await darDeAltaDeportistaDePrueba(equipoId)
    const soloAnio = await darDeAltaDeportistaDePrueba(equipoId)
    const sinNada = await darDeAltaDeportistaDePrueba(equipoId)
    const familiaInactiva = await darDeAltaDeportistaDePrueba(equipoId)

    await fijarFechaNacimiento(conTutores, '2012-03-15')
    await fijarFechaNacimiento(soloAnio, '2011-12-31', true)
    await crearFamiliaDePrueba(conTutores, [
      { telefono: '600111222' },
      { telefono: '600333444' },
      { telefono: null },
      { telefono: '600999999', fechaBaja: '2026-01-01' },
    ])
    await crearFamiliaDePrueba(familiaInactiva, [{ telefono: '600555666' }], { activa: false })

    const detalle = await obtenerDetalleEquipoEntrenador(entrenadorId, equipoId)
    const contactoDe = (personaId: string) => detalle!.jugadores.find((j) => j.personaId === personaId)!.contacto

    expect(contactoDe(conTutores)).toEqual({
      edad: calcularEdad('2012-03-15', HOY_CLUB),
      telefonosTutores: ['600111222', '600333444'],
    })
    // Solo el año: edad mínima (31/12), nunca mayor que la real.
    expect(contactoDe(soloAnio)).toEqual({ edad: calcularEdad('2011-12-31', HOY_CLUB), telefonosTutores: [] })
    expect(contactoDe(sinNada)).toEqual({ edad: null, telefonosTutores: [] })
    expect(contactoDe(familiaInactiva)!.telefonosTutores).toEqual([])

    // Ni la fecha completa, ni email, ni dirección, ni DNI viajan al cliente.
    const serializado = JSON.stringify(detalle)
    expect(serializado).not.toContain('2012-03-15')
    expect(serializado).not.toContain('tutor@test.local')
    expect(serializado).not.toContain('Calle Falsa')
  })

  it('la vista Deportista (obtenerMiEquipoDeportista) nunca recibe el contacto de sus compañeras', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    const companera = await darDeAltaDeportistaDePrueba(equipoId)
    await crearFamiliaDePrueba(companera, [{ telefono: '600777888' }])

    const equipo = await obtenerMiEquipoDeportista([equipoId], null, entrenadorId)

    expect(equipo!.jugadores[0].contacto).toBeUndefined()
    expect(JSON.stringify(equipo)).not.toContain('600777888')
  })
})

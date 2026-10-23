import { randomUUID } from 'node:crypto'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { crearPerfilDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { filasVisibles } from '../setup/rlsDePrueba'

// Techdebt #984 (fase 4 de #892): RLS real en lo deportivo y en las ligas.
// Lectura para los usuarios del club; escritura de la gestión deportiva, del
// personal (sesiones y partidos), de los miembros del equipo (materializar
// una ocurrencia) y del árbitro asignado (resultados de liga). Lo que se
// escribe como usuario se deshace (`filasVisibles`).

const limpieza = registroDeLimpieza()
const RLS = /row-level security/

const u = {} as Record<'directorTecnico' | 'entrenador' | 'deportista' | 'otraDeportista' | 'arbitro' | 'otroArbitro', string>
const SIN_CLUB = randomUUID() // un usuario que no existe: sin persona ni club
let equipoId: string
let otroEquipo: string
let canchaId: string
let horarioId: string
let horarioAjeno: string
let eventoId: string
let sesionId: string
let partidoId: string
let competicionId: string
let ligaPartidoId: string
let edicionId: string

beforeAll(async () => {
  const roles = {
    directorTecnico: 'director_tecnico',
    entrenador: 'entrenador',
    deportista: 'deportista',
    otraDeportista: 'deportista',
    arbitro: 'arbitro',
    otroArbitro: 'arbitro',
  } as const
  for (const [clave, rol] of Object.entries(roles)) {
    u[clave as keyof typeof u] = limpieza.usuario(await crearPerfilDePrueba(`rls-984-${clave}-${randomUUID()}@test.local`, { rol }))
  }
  const personaDeportista = await personaIdDe(u.deportista)
  const personaArbitro = await personaIdDe(u.arbitro)

  await conTransaccionPropietario(async (client) => {
    const uno = async (sql: string, parametros: unknown[] = []) => (await client.query<{ id: string }>(sql, parametros)).rows[0].id
    const pabellonId = limpieza.pabellon(await uno(`insert into pabellones (nombre) values ($1) returning id`, [`Pabellón RLS 984 ${randomUUID()}`]))
    canchaId = await uno(`insert into canchas (pabellon_id, nombre) values ($1, 'Pista RLS') returning id`, [pabellonId])
    equipoId = limpieza.equipo(await uno('insert into equipos (nombre, entrenador_principal_id) values ($1, $2) returning id', [`Equipo RLS 984 ${randomUUID()}`, u.entrenador]))
    otroEquipo = limpieza.equipo(await uno('insert into equipos (nombre) values ($1) returning id', [`Equipo RLS 984 otro ${randomUUID()}`]))
    await client.query('insert into equipo_deportistas (persona_id, equipo_id) values ($1, $2)', [personaDeportista, equipoId])

    const horario = (equipo: string, hora: string) =>
      uno(
        `insert into horarios_planificados (equipo_id, cancha_id, entrenador_habitual_id, dia_semana, hora_inicio, duracion_minutos, vigente_desde)
         values ($1, $2, $3, 3, $4, 90, '2020-01-01') returning id`,
        [equipo, canchaId, u.entrenador, hora]
      )
    horarioId = await horario(equipoId, '18:00')
    horarioAjeno = await horario(otroEquipo, '20:00')
    await client.query(`insert into horarios_ocurrencias_canceladas (horario_planificado_id, fecha, motivo) values ($1, '2033-01-05', 'otros')`, [horarioId])

    eventoId = await uno(`insert into eventos (tipo, equipo_id, fecha_hora, duracion_minutos) values ('partido', $1, '2033-02-01T10:00:00Z', 90) returning id`, [equipoId])
    partidoId = await uno(`insert into partidos (evento_id, es_local, rival) values ($1, true, 'Rival RLS 984') returning id`, [eventoId])
    const eventoSesion = await uno(`insert into eventos (tipo, equipo_id, cancha_id, fecha_hora, duracion_minutos) values ('entrenamiento', $1, $2, '2033-02-02T10:00:00Z', 90) returning id`, [equipoId, canchaId])
    sesionId = await uno('insert into sesiones (evento_id, entrenador_asignado_id, entrenador_real_id) values ($1, $2, $2) returning id', [eventoSesion, u.entrenador])

    const proveedorManual = await uno(`select id from proveedores_competicion where code = 'manual'`)
    competicionId = limpieza.competicion(
      await uno('insert into competiciones (equipo_id, proveedor_id, external_id, temporada_externa) values ($1, $2, $3, $4) returning id', [equipoId, proveedorManual, `rls-984-${randomUUID()}`, 'rls-984'])
    )

    // Liga mínima: edición, dos participantes externos, una jornada y un partido, con el árbitro asignado a la edición.
    const ligaId = limpieza.liga(
      await uno(`insert into proveedores_competicion (code, nombre, tipo, adaptador, activo) values ($1, $2, 'liga', 'liga', true) returning id`, [
        `rls984-${randomUUID().slice(0, 8)}`,
        `Liga RLS 984 ${randomUUID()}`,
      ])
    )
    const temporadaId = limpieza.temporada(
      await uno(`insert into temporadas (nombre, fecha_inicio, fecha_fin, activa, cerrada) values ($1, '2033-09-01', '2034-06-30', false, false) returning id`, [`Temporada RLS 984 ${randomUUID()}`])
    )
    edicionId = await uno('insert into liga_ediciones (proveedor_id, temporada_id) values ($1, $2) returning id', [ligaId, temporadaId])
    const clubLiga = async (nombre: string) =>
      (await client.query<{ id: number }>('insert into liga_clubes (proveedor_id, nombre) values ($1, $2) returning id', [ligaId, nombre])).rows[0].id
    const participante = async (n: number) =>
      uno(`insert into liga_participantes (edicion_id, liga_club_id, nombre, club_nombre) values ($1, $2, $3, 'Club RLS') returning id`, [
        edicionId,
        await clubLiga(`Club RLS ${n}`),
        `Equipo liga ${n}`,
      ])
    const local = await participante(0)
    const visitante = await participante(1)
    const ligaPabellon = await uno(
      `insert into liga_pabellones (edicion_id, nombre, direccion, cancha_1_nombre, cancha_2_nombre) values ($1, 'Pabellón liga', 'Calle', 'A', 'B') returning id`,
      [edicionId]
    )
    const jornada = await uno(
      `insert into liga_jornadas (edicion_id, numero, fecha, liga_pabellon_id, partidos_por_equipo, hora_inicio, duracion_min) values ($1, 1, '2033-11-05', $2, 1, '10:00', 60) returning id`,
      [edicionId, ligaPabellon]
    )
    ligaPartidoId = await uno(
      `insert into liga_partidos (edicion_id, jornada_id, local_id, visitante_id, cancha, franja, fecha_hora) values ($1, $2, $3, $4, 1, 0, '2033-11-05T09:00:00Z') returning id`,
      [edicionId, jornada, local, visitante]
    )
    await client.query('insert into liga_arbitros_asignaciones (persona_id, edicion_id) values ($1, $2)', [personaArbitro, edicionId])
  })
})

afterAll(() => limpieza.limpiar())

describe('RLS real: lectura de lo deportivo', () => {
  it('cualquier usuario del club ve eventos, sesiones, partidos, horarios y ligas; quien no tiene club, no', async () => {
    const consultas: [string, string][] = [
      ['select 1 from eventos where id = $1', eventoId],
      ['select 1 from sesiones where id = $1', sesionId],
      ['select 1 from partidos where id = $1', partidoId],
      // Las vistas de detalle (security_invoker) aplican el RLS de quien consulta.
      ['select 1 from sesiones_detalle where id = $1', sesionId],
      ['select 1 from partidos_detalle where id = $1', partidoId],
      ['select 1 from horarios_planificados where id = $1', horarioId],
      ['select 1 from horarios_ocurrencias_canceladas where horario_planificado_id = $1', horarioId],
      ['select 1 from liga_partidos where id = $1', ligaPartidoId],
      ['select 1 from liga_ediciones where id = $1', edicionId],
    ]
    for (const [sql, id] of consultas) {
      expect({ sql, filas: await filasVisibles(u.otraDeportista, sql, [id]) }).toEqual({ sql, filas: 1 })
      expect({ sql, filas: await filasVisibles(SIN_CLUB, sql, [id]) }).toEqual({ sql, filas: 0 })
    }
  })
})

describe('RLS real: eventos, horarios y competiciones', () => {
  it('los escribe la gestión deportiva, no un entrenador', async () => {
    const evento = `insert into eventos (tipo, equipo_id, fecha_hora) values ('partido', $1, '2033-03-01T10:00:00Z')`
    expect(await filasVisibles(u.directorTecnico, evento, [equipoId])).toBe(1)
    await expect(filasVisibles(u.entrenador, evento, [equipoId])).rejects.toThrow(RLS)
    expect(await filasVisibles(u.entrenador, `update eventos set duracion_minutos = 60 where id = $1`, [eventoId])).toBe(0)

    const horario = 'update horarios_planificados set duracion_minutos = 60 where id = $1'
    expect(await filasVisibles(u.directorTecnico, horario, [horarioId])).toBe(1)
    expect(await filasVisibles(u.entrenador, horario, [horarioId])).toBe(0)

    const ocupacion = 'insert into evento_canchas (evento_id, cancha_id) values ($1, $2)'
    expect(await filasVisibles(u.directorTecnico, ocupacion, [eventoId, canchaId])).toBe(1)
    await expect(filasVisibles(u.entrenador, ocupacion, [eventoId, canchaId])).rejects.toThrow(RLS)

    const partidoCompeticion = `insert into partidos_competicion (competicion_id, external_id, fecha_hora, local_nombre, visitante_nombre, estado)
                                values ($1, $2, now(), 'A', 'B', 'programado')`
    expect(await filasVisibles(u.directorTecnico, partidoCompeticion, [competicionId, randomUUID()])).toBe(1)
    await expect(filasVisibles(u.entrenador, partidoCompeticion, [competicionId, randomUUID()])).rejects.toThrow(RLS)

    const cancelar = `insert into horarios_ocurrencias_canceladas (horario_planificado_id, fecha, motivo) values ($1, '2033-01-12', 'otros')`
    expect(await filasVisibles(u.directorTecnico, cancelar, [horarioId])).toBe(1)
    await expect(filasVisibles(u.entrenador, cancelar, [horarioId])).rejects.toThrow(RLS)
  })

  it('una deportista materializa una ocurrencia de su equipo (y retira su cancelación), no de otro', async () => {
    const materializar = `insert into eventos (tipo, equipo_id, cancha_id, horario_planificado_id, fecha_hora, duracion_minutos)
                          values ('entrenamiento', $1, $2, $3, '2033-01-05T17:00:00Z', 90)`
    expect(await filasVisibles(u.deportista, materializar, [equipoId, canchaId, horarioId])).toBe(1)
    await expect(filasVisibles(u.deportista, materializar, [otroEquipo, canchaId, horarioAjeno])).rejects.toThrow(RLS)

    const retirar = 'delete from horarios_ocurrencias_canceladas where horario_planificado_id = $1'
    expect(await filasVisibles(u.deportista, retirar, [horarioId])).toBe(1)
    expect(await filasVisibles(u.otraDeportista, retirar, [horarioId])).toBe(0)
  })
})

describe('RLS real: sesiones y partidos', () => {
  it('los lleva el personal del club, no una deportista ni un árbitro', async () => {
    const sesion = `update sesiones set observaciones = 'RLS' where id = $1`
    expect(await filasVisibles(u.entrenador, sesion, [sesionId])).toBe(1)
    expect(await filasVisibles(u.deportista, sesion, [sesionId])).toBe(0)

    const partido = `update partidos set lugar = 'RLS' where id = $1`
    expect(await filasVisibles(u.entrenador, partido, [partidoId])).toBe(1)
    expect(await filasVisibles(u.deportista, partido, [partidoId])).toBe(0)
    expect(await filasVisibles(u.arbitro, partido, [partidoId])).toBe(0)
  })

  it('los crea y borra la gestión deportiva, no un entrenador', async () => {
    await expect(filasVisibles(u.entrenador, `insert into partidos (evento_id, es_local, rival) values ($1, true, 'Otro')`, [eventoId])).rejects.toThrow(RLS)
    expect(await filasVisibles(u.directorTecnico, 'delete from partidos where id = $1', [partidoId])).toBe(1)
    expect(await filasVisibles(u.entrenador, 'delete from partidos where id = $1', [partidoId])).toBe(0)
    expect(await filasVisibles(u.directorTecnico, 'delete from sesiones where id = $1', [sesionId])).toBe(1)
    expect(await filasVisibles(u.entrenador, 'delete from sesiones where id = $1', [sesionId])).toBe(0)
  })
})

describe('RLS real: ligas', () => {
  it('el resultado lo llevan el organizador y el árbitro asignado, no otro árbitro', async () => {
    const empezar = `update liga_partidos set estado = 'en_curso' where id = $1`
    expect(await filasVisibles(u.directorTecnico, empezar, [ligaPartidoId])).toBe(1)
    expect(await filasVisibles(u.arbitro, empezar, [ligaPartidoId])).toBe(1)
    expect(await filasVisibles(u.otroArbitro, empezar, [ligaPartidoId])).toBe(0)

    const punto = `insert into liga_partidos_puntos (partido_id, set_numero, tipo, puntos_local, puntos_visitante) values ($1, 1, 'punto', 1, 0)`
    expect(await filasVisibles(u.arbitro, punto, [ligaPartidoId])).toBe(1)
    await expect(filasVisibles(u.otroArbitro, punto, [ligaPartidoId])).rejects.toThrow(RLS)

    const correccion = 'insert into liga_partidos_correcciones (partido_id) values ($1)'
    expect(await filasVisibles(u.arbitro, correccion, [ligaPartidoId])).toBe(1)
    await expect(filasVisibles(u.otroArbitro, correccion, [ligaPartidoId])).rejects.toThrow(RLS)
  })

  it('lo demás de la liga solo lo escribe el organizador', async () => {
    const edicion = `update liga_ediciones set temporada_id = temporada_id where id = $1`
    expect(await filasVisibles(u.directorTecnico, edicion, [edicionId])).toBe(1)
    expect(await filasVisibles(u.arbitro, edicion, [edicionId])).toBe(0)
    expect(await filasVisibles(u.arbitro, 'delete from liga_partidos where id = $1', [ligaPartidoId])).toBe(0)
  })
})

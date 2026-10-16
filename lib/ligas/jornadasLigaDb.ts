import type { PoolClient } from 'pg'
import { construirFechaHora } from '@/lib/zonaHoraria'
import { edicionAbierta, obtenerParticipantes } from './edicionLiga'
import { generarJornada, type PartidoPropuesto } from './generadorJornada'
import type { EstadoPartidoLiga } from './resultadoPartidoLiga'
import { horaDeFranja, validarPartidosJornada, type DatosJornada } from './jornadasLiga'

/**
 * Jornadas de una edición de liga y sus partidos (feature #830). El permiso
 * (`gestionarDeportivo`) lo comprueba el llamante (Server Actions de
 * app/admin/ligas/actions.ts). Confirmar una jornada en un pabellón del club
 * materializa cada partido con un equipo propio como `eventos` + `partidos`
 * (`origen = 'liga'`): así ocupa la cancha en el cuadrante y entra en la
 * detección de conflictos como cualquier partido local. En un pabellón
 * externo no se toca el cuadrante.
 */

type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string; errores?: string[] }

export type PartidoJornadaVista = {
  id: string
  localId: string
  visitanteId: string
  localNombre: string
  visitanteNombre: string
  cancha: 1 | 2
  franja: number
  /** `HH:MM` en la zona del club. */
  hora: string
  estado: EstadoPartidoLiga
}

export type JornadaVista = {
  id: string
  numero: number
  /** `AAAA-MM-DD`. */
  fecha: string
  ligaPabellonId: string
  pabellonNombre: string
  /** Nombre de cada cancha del pabellón (una o dos). */
  canchas: string[]
  horaInicio: string
  duracionMin: number
  partidosPorEquipo: number
  equipoIds: string[]
  partidos: PartidoJornadaVista[]
}

export type AvisoConflicto = { equipo: string; hora: string; con: string; motivo: 'cancha' | 'equipo' }

export type EntradaConfirmacion = {
  ligaPabellonId: string
  equipoIds: string[]
  datos: DatosJornada
  partidos: PartidoPropuesto[]
}

type PabellonJornada = {
  id: string
  pabellonId: string | null
  nombre: string
  direccion: string | null
  canchaIds: [string | null, string | null]
  canchas: string[]
}

async function obtenerPabellonJornada(client: PoolClient, edicionId: string, ligaPabellonId: string): Promise<PabellonJornada | null> {
  const { rows } = await client.query<{
    id: string
    pabellon_id: string | null
    nombre: string
    direccion: string | null
    cancha_1_id: string | null
    cancha_2_id: string | null
    cancha_1: string
    cancha_2: string | null
  }>(
    `select lp.id, lp.pabellon_id, lp.cancha_1_id, lp.cancha_2_id,
            coalesce(p.nombre, lp.nombre) as nombre,
            coalesce(p.direccion, lp.direccion) as direccion,
            coalesce(c1.nombre, lp.cancha_1_nombre) as cancha_1,
            coalesce(c2.nombre, lp.cancha_2_nombre) as cancha_2
       from liga_pabellones lp
       left join pabellones p on p.id = lp.pabellon_id
       left join canchas c1 on c1.id = lp.cancha_1_id
       left join canchas c2 on c2.id = lp.cancha_2_id
      where lp.id = $1 and lp.edicion_id = $2`,
    [ligaPabellonId, edicionId]
  )
  const fila = rows[0]
  if (!fila) return null
  return {
    id: fila.id,
    pabellonId: fila.pabellon_id,
    nombre: fila.nombre,
    direccion: fila.direccion,
    canchaIds: [fila.cancha_1_id, fila.cancha_2_id],
    canchas: [fila.cancha_1, fila.cancha_2].filter((c): c is string => c !== null),
  }
}

/** Duración de un partido según las reglas de la edición (por defecto de una jornada nueva). */
export async function obtenerDuracionPartidoEdicion(client: PoolClient, edicionId: string): Promise<number> {
  const { rows } = await client.query<{ duracion_partido_min: number }>('select duracion_partido_min from liga_ediciones where id = $1', [edicionId])
  return rows[0]?.duracion_partido_min ?? 60
}

/** Cruces ya jugados o programados en la edición (los no jugados, anulados por un no presentado, no cuentan). */
export async function obtenerCrucesPrevios(client: PoolClient, edicionId: string): Promise<[string, string][]> {
  const { rows } = await client.query<{ local_id: string; visitante_id: string }>(
    `select local_id, visitante_id from liga_partidos where edicion_id = $1 and estado <> 'no_jugado'`,
    [edicionId]
  )
  return rows.map((f) => [f.local_id, f.visitante_id])
}

/** Jornadas de la edición con sus equipos y partidos, de la más antigua a la más reciente. */
export async function obtenerJornadas(client: PoolClient, edicionId: string): Promise<JornadaVista[]> {
  const { rows: jornadas } = await client.query<{
    id: string
    numero: number
    fecha: string
    liga_pabellon_id: string
    partidos_por_equipo: number
    hora_inicio: string
    duracion_min: number
  }>(
    `select id, numero, to_char(fecha, 'YYYY-MM-DD') as fecha, liga_pabellon_id, partidos_por_equipo,
            to_char(hora_inicio, 'HH24:MI') as hora_inicio, duracion_min
       from liga_jornadas
      where edicion_id = $1
      order by fecha, numero`,
    [edicionId]
  )
  if (jornadas.length === 0) return []

  const { rows: pabellones } = await client.query<{ id: string; nombre: string; cancha_1: string; cancha_2: string | null }>(
    `select lp.id, coalesce(p.nombre, lp.nombre) as nombre,
            coalesce(c1.nombre, lp.cancha_1_nombre) as cancha_1,
            coalesce(c2.nombre, lp.cancha_2_nombre) as cancha_2
       from liga_pabellones lp
       left join pabellones p on p.id = lp.pabellon_id
       left join canchas c1 on c1.id = lp.cancha_1_id
       left join canchas c2 on c2.id = lp.cancha_2_id
      where lp.edicion_id = $1`,
    [edicionId]
  )
  const { rows: equipos } = await client.query<{ jornada_id: string; participante_id: string }>(
    `select je.jornada_id, je.participante_id
       from liga_jornada_equipos je
       join liga_jornadas j on j.id = je.jornada_id
      where j.edicion_id = $1`,
    [edicionId]
  )
  const { rows: partidos } = await client.query<{
    id: string
    jornada_id: string
    local_id: string
    visitante_id: string
    local_nombre: string
    visitante_nombre: string
    cancha: number
    franja: number
    hora: string
    estado: PartidoJornadaVista['estado']
  }>(
    `select lpa.id, lpa.jornada_id, lpa.local_id, lpa.visitante_id,
            coalesce(el.nombre, pl.nombre) as local_nombre,
            coalesce(ev.nombre, pv.nombre) as visitante_nombre,
            lpa.cancha, lpa.franja,
            to_char(lpa.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') as hora,
            lpa.estado
       from liga_partidos lpa
       join liga_participantes pl on pl.id = lpa.local_id
       left join equipos el on el.id = pl.equipo_id
       join liga_participantes pv on pv.id = lpa.visitante_id
       left join equipos ev on ev.id = pv.equipo_id
      where lpa.edicion_id = $1
      order by lpa.franja, lpa.cancha`,
    [edicionId]
  )

  return jornadas.map((j) => {
    const pabellon = pabellones.find((p) => p.id === j.liga_pabellon_id)
    return {
      id: j.id,
      numero: j.numero,
      fecha: j.fecha,
      ligaPabellonId: j.liga_pabellon_id,
      pabellonNombre: pabellon?.nombre ?? '',
      canchas: pabellon ? [pabellon.cancha_1, pabellon.cancha_2].filter((c): c is string => c !== null) : [],
      horaInicio: j.hora_inicio,
      duracionMin: j.duracion_min,
      partidosPorEquipo: j.partidos_por_equipo,
      equipoIds: equipos.filter((e) => e.jornada_id === j.id).map((e) => e.participante_id),
      partidos: partidos
        .filter((p) => p.jornada_id === j.id)
        .map((p) => ({
          id: p.id,
          localId: p.local_id,
          visitanteId: p.visitante_id,
          localNombre: p.local_nombre,
          visitanteNombre: p.visitante_nombre,
          cancha: p.cancha === 2 ? 2 : 1,
          franja: p.franja,
          hora: p.hora,
          estado: p.estado,
        })),
    }
  })
}

/** Los ids de equipos deben ser participantes distintos de la edición (mínimo dos). */
async function validarEquipos(client: PoolClient, edicionId: string, equipoIds: string[]): Promise<string | null> {
  const unicos = new Set(equipoIds)
  if (unicos.size !== equipoIds.length) return 'Hay equipos repetidos.'
  if (unicos.size < 2) return 'Elige al menos dos equipos para la jornada.'
  const participantes = await obtenerParticipantes(client, edicionId)
  const ids = new Set(participantes.map((p) => p.id))
  if (![...unicos].every((id) => ids.has(id))) return 'Solo pueden jugar los participantes de la edición.'
  return null
}

/**
 * Propuesta de enfrentamientos (sin escribir nada): el generador puro con los
 * cruces ya programados de la edición. Otra propuesta = otra `semilla`.
 */
export async function proponerJornada(
  client: PoolClient,
  edicionId: string,
  entrada: { ligaPabellonId: string; equipoIds: string[]; partidosPorEquipo: number; semilla: number }
): Promise<Resultado<{ partidos: PartidoPropuesto[]; faltan: { equipoId: string; faltan: number }[] }>> {
  const pabellon = await obtenerPabellonJornada(client, edicionId, entrada.ligaPabellonId)
  if (!pabellon) return { ok: false, error: 'El pabellón ya no está en la liga. Recarga la página.' }
  const errorEquipos = await validarEquipos(client, edicionId, entrada.equipoIds)
  if (errorEquipos) return { ok: false, error: errorEquipos }

  const participantes = await obtenerParticipantes(client, edicionId)
  const elegidos = participantes.filter((p) => entrada.equipoIds.includes(p.id))
  const { partidos, faltan } = generarJornada({
    equipos: elegidos.map((p) => ({ id: p.id, clubId: p.clubNombre.trim().toLowerCase() })),
    partidosPorEquipo: entrada.partidosPorEquipo,
    yaCruzados: await obtenerCrucesPrevios(client, edicionId),
    semilla: entrada.semilla,
    canchas: pabellon.canchas.length >= 2 ? 2 : 1,
  })
  return { ok: true, partidos, faltan }
}

/** Avisos (no bloqueantes) de choque con entrenamientos y partidos del club, mismo criterio que un partido local. */
async function avisosDeConflicto(
  client: PoolClient,
  entrada: { canchaId: string; fechaHora: string; duracionMin: number; equipos: { id: string; nombre: string }[] }
): Promise<AvisoConflicto[]> {
  const avisos: AvisoConflicto[] = []
  for (const [indice, equipo] of entrada.equipos.entries()) {
    const { rows } = await client.query<{ equipo_nombre: string; hora_texto: string; motivo: string }>(
      'select equipo_nombre, hora_texto, motivo from comprobar_conflicto_horario($1, $2, $3, $4)',
      [entrada.canchaId, entrada.fechaHora, entrada.duracionMin, equipo.id]
    )
    for (const fila of rows) {
      const motivo = fila.motivo === 'cancha' ? 'cancha' : 'equipo'
      // La cancha ocupada es una sola: se avisa una vez, con el primer equipo propio.
      if (motivo === 'cancha' && indice > 0) continue
      avisos.push({ equipo: equipo.nombre, hora: fila.hora_texto, con: fila.equipo_nombre, motivo })
    }
  }
  return avisos
}

/** Confirma una jornada: la guarda con sus equipos y partidos y, en un pabellón del club, ocupa el cuadrante. */
export async function confirmarJornada(
  client: PoolClient,
  edicionId: string,
  entrada: EntradaConfirmacion
): Promise<Resultado<{ jornadaId: string; avisos: AvisoConflicto[] }>> {
  const edicion = await edicionAbierta(client, edicionId)
  if (!edicion.ok) return edicion
  const pabellon = await obtenerPabellonJornada(client, edicionId, entrada.ligaPabellonId)
  if (!pabellon) return { ok: false, error: 'El pabellón ya no está en la liga. Recarga la página.' }
  const errorEquipos = await validarEquipos(client, edicionId, entrada.equipoIds)
  if (errorEquipos) return { ok: false, error: errorEquipos }
  if (entrada.partidos.length === 0) return { ok: false, error: 'La jornada necesita al menos un partido.' }
  if (entrada.partidos.some((p) => p.cancha > pabellon.canchas.length)) {
    return { ok: false, error: 'Ese pabellón solo tiene una cancha.' }
  }
  const validacion = validarPartidosJornada(entrada.partidos, {
    equipoIds: entrada.equipoIds,
    yaCruzados: await obtenerCrucesPrevios(client, edicionId),
    datos: entrada.datos,
  })
  if (!validacion.ok) return { ok: false, error: validacion.errores[0], errores: validacion.errores }

  const participantes = await obtenerParticipantes(client, edicionId)
  const porId = new Map(participantes.map((p) => [p.id, p]))
  const { rows: ligaRows } = await client.query<{ nombre: string }>(
    `select p.nombre from liga_ediciones e join proveedores_competicion p on p.id = e.proveedor_id where e.id = $1`,
    [edicionId]
  )
  const ligaNombre = ligaRows[0]?.nombre ?? null

  // Todo se calcula y se avisa antes de insertar nada: así un partido de esta
  // misma jornada nunca cuenta como conflicto de otro.
  const detalle = entrada.partidos.map((p) => {
    const hora = horaDeFranja(entrada.datos.horaInicio, entrada.datos.duracionMin, p.franja) as string
    return { ...p, hora, fechaHora: construirFechaHora(entrada.datos.fecha, hora) }
  })
  const avisos: AvisoConflicto[] = []
  if (pabellon.pabellonId) {
    for (const p of detalle) {
      const canchaId = pabellon.canchaIds[p.cancha - 1]
      const propios = [p.localId, p.visitanteId]
        .map((id) => porId.get(id))
        .filter((x): x is NonNullable<typeof x> => !!x && x.equipoId !== null)
        .map((x) => ({ id: x.equipoId as string, nombre: x.nombre }))
      if (canchaId && propios.length > 0) {
        avisos.push(...(await avisosDeConflicto(client, { canchaId, fechaHora: p.fechaHora, duracionMin: entrada.datos.duracionMin, equipos: propios })))
      }
    }
  }

  const { rows: numeroRows } = await client.query<{ numero: number }>(
    'select coalesce(max(numero), 0) + 1 as numero from liga_jornadas where edicion_id = $1',
    [edicionId]
  )
  const numero = numeroRows[0].numero
  const { rows: jornadaRows } = await client.query<{ id: string }>(
    `insert into liga_jornadas (edicion_id, numero, fecha, liga_pabellon_id, partidos_por_equipo, hora_inicio, duracion_min)
     values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [edicionId, numero, entrada.datos.fecha, pabellon.id, entrada.datos.partidosPorEquipo, entrada.datos.horaInicio, entrada.datos.duracionMin]
  )
  const jornadaId = jornadaRows[0].id
  await client.query('insert into liga_jornada_equipos (jornada_id, participante_id) select $1, unnest($2::uuid[])', [jornadaId, entrada.equipoIds])

  try {
    for (const p of detalle) {
      const { rows } = await client.query<{ id: string }>(
        `insert into liga_partidos (edicion_id, jornada_id, local_id, visitante_id, cancha, franja, fecha_hora)
         values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [edicionId, jornadaId, p.localId, p.visitanteId, p.cancha, p.franja, p.fechaHora]
      )
      if (pabellon.pabellonId) {
        await materializarPartido(client, {
          ligaPartidoId: rows[0].id,
          local: porId.get(p.localId)!,
          visitante: porId.get(p.visitanteId)!,
          canchaId: pabellon.canchaIds[p.cancha - 1],
          fechaHora: p.fechaHora,
          duracionMin: entrada.datos.duracionMin,
          jornada: `Jornada ${numero}`,
          competicion: ligaNombre,
          lugar: pabellon.nombre,
          direccion: pabellon.direccion,
        })
      }
    }
  } catch (error) {
    // Dos confirmaciones a la vez con el mismo cruce: lo frena el índice único.
    if ((error as { code?: string }).code === '23505') {
      return { ok: false, error: 'Algún cruce ya está programado en otra jornada. Recarga y vuelve a proponer.' }
    }
    throw error
  }
  return { ok: true, jornadaId, avisos }
}

type ParticipanteVista = Awaited<ReturnType<typeof obtenerParticipantes>>[number]

/**
 * Un `eventos` + `partidos` por cada equipo propio del partido. El primero
 * (físicamente local) ocupa la cancha; si los dos son del club, el segundo
 * consta como visitante en ese pabellón, sin cancha propia: así el cuadrante
 * no dibuja el mismo partido dos veces.
 */
async function materializarPartido(
  client: PoolClient,
  datos: {
    ligaPartidoId: string
    local: ParticipanteVista
    visitante: ParticipanteVista
    canchaId: string | null
    fechaHora: string
    duracionMin: number
    jornada: string
    competicion: string | null
    lugar: string
    direccion: string | null
  }
) {
  const propios = [
    { equipo: datos.local, rival: datos.visitante },
    { equipo: datos.visitante, rival: datos.local },
  ].filter((x) => x.equipo.equipoId !== null)
  for (const [indice, { equipo, rival }] of propios.entries()) {
    const esLocal = indice === 0
    const { rows } = await client.query<{ id: string }>(
      `insert into eventos (tipo, equipo_id, cancha_id, fecha_hora, duracion_minutos, estado, liga_partido_id)
       values ('partido', $1, $2, $3, $4, 'pendiente', $5) returning id`,
      [equipo.equipoId, esLocal ? datos.canchaId : null, datos.fechaHora, datos.duracionMin, datos.ligaPartidoId]
    )
    await client.query(
      `insert into partidos (evento_id, rival, es_local, lugar, direccion, jornada, competicion, origen)
       values ($1, $2, $3, $4, $5, $6, $7, 'liga')`,
      [rows[0].id, rival.nombre, esLocal, esLocal ? null : datos.lugar, esLocal ? null : datos.direccion, datos.jornada, datos.competicion]
    )
  }
}

/** Elimina una jornada con sus partidos (y su huella en el cuadrante), salvo que alguno ya esté en curso o finalizado. */
export async function eliminarJornada(client: PoolClient, jornadaId: string): Promise<Resultado> {
  const { rows } = await client.query<{ edicion_id: string }>('select edicion_id from liga_jornadas where id = $1', [jornadaId])
  if (rows.length === 0) return { ok: false, error: 'La jornada ya no existe. Recarga la página.' }
  const edicion = await edicionAbierta(client, rows[0].edicion_id)
  if (!edicion.ok) return edicion
  const { rows: jugados } = await client.query("select 1 from liga_partidos where jornada_id = $1 and estado in ('en_curso', 'finalizado') limit 1", [jornadaId])
  if (jugados.length > 0) return { ok: false, error: 'No se puede eliminar una jornada con partidos en curso o ya jugados.' }
  await client.query('delete from liga_jornadas where id = $1', [jornadaId])
  return { ok: true }
}

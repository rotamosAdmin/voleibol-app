import type { EstadoPartidoLiga } from './resultadoPartidoLiga'

/**
 * Contrato de la API pública de una edición de liga (feature #834): solo
 * lectura y solo datos deportivos — nombres de equipos y clubes, nunca
 * personas (ni árbitros). Los serializadores copian campo a campo (lista
 * blanca): lo que no aparece aquí no sale por la API aunque la consulta lo
 * traiga. Puro, sin BD.
 */

export type EquipoPublico = {
  /** Id del participante en la edición: estable mientras el participante exista. */
  id: string
  nombre: string
  club: string
  /**
   * Feature #966: URL absoluta del PNG del escudo del club, pública y sin
   * caducidad; cambia si cambia el escudo (cada subida es un fichero nuevo).
   * `null` sin escudo.
   */
  escudo: string | null
}

export type EdicionPublica = {
  liga: { id: string; nombre: string }
  temporada: { id: string; nombre: string }
  reglas: {
    setsPartido: number
    puntosSet: number
    puntosSetDecisivo: number
    diferenciaMinima: number
    duracionPartidoMin: number
  }
}

export type PartidoJornadaPublico = {
  id: string
  /** `HH:MM` en la zona del club. */
  hora: string
  cancha: string
  local: EquipoPublico
  visitante: EquipoPublico
  estado: EstadoPartidoLiga
}

/** Estado de una jornada (feature #966), según sus partidos. */
export type EstadoJornadaPublica = 'programada' | 'en_juego' | 'finalizada'

export type JornadaPublica = {
  numero: number
  /** `AAAA-MM-DD`. */
  fecha: string
  estado: EstadoJornadaPublica
  pabellon: { nombre: string; direccion: string | null }
  partidos: PartidoJornadaPublico[]
}

/**
 * Progreso del calendario (feature #966): una liga solo ida tiene N·(N−1)/2
 * cruces con N participantes; programados son los que ya están en alguna
 * jornada (un partido anulado deja su cruce libre).
 */
export type CalendarioPublico = { crucesTotales: number; crucesProgramados: number }

export type RespuestaJornadas = EdicionPublica & { calendario: CalendarioPublico; jornadas: JornadaPublica[] }

export type SetPublico = { local: number; visitante: number }

export type ResultadoPublico = {
  id: string
  local: EquipoPublico
  visitante: EquipoPublico
  setsLocal: number
  setsVisitante: number
  /** Puntos de cada set jugado, desde el local. */
  sets: SetPublico[]
  /** Feature #966: URL absoluta de la página pública del acta (HTML, permanente). */
  acta: string | null
  /** Feature #966: partido dado por finalizado 0-2 porque `ausente` (id del equipo) no se presentó; `null` si se jugó. */
  incomparecencia: { ausente: string } | null
}

export type JornadaResultadosPublica = {
  numero: number
  fecha: string
  resultados: ResultadoPublico[]
}

export type RespuestaResultados = EdicionPublica & { jornadas: JornadaResultadosPublica[] }

export type FilaClasificacionPublica = {
  /** Empatados comparten posición y el siguiente salta tantas como empatados (1, 1, 3). */
  posicion: number
  equipo: EquipoPublico
  puntos: number
  jugados: number
  ganados: number
  perdidos: number
  ganados3: number
  ganados2: number
  perdidos1: number
  perdidos0: number
  setsFavor: number
  setsContra: number
  puntosFavor: number
  puntosContra: number
}

export type RespuestaClasificacion = EdicionPublica & { clasificacion: FilaClasificacionPublica[] }

// ───────────────────────── Entradas (lo que leen las consultas) ─────────────────────────

export type EntradaEdicion = {
  ligaId: string
  ligaNombre: string
  temporadaId: string
  temporadaNombre: string
  setsPartido: number
  puntosSet: number
  puntosSetDecisivo: number
  diferenciaMinima: number
  duracionPartidoMin: number
}

/** `escudoUrl` ya absoluta. */
export type EntradaEquipo = { id: string; nombre: string; clubNombre: string; escudoUrl: string | null }

export type EntradaPartido = {
  id: string
  localId: string
  visitanteId: string
  hora: string
  /** Nombre de la cancha en el pabellón de la jornada. */
  cancha: string
  estado: EstadoPartidoLiga
  setsLocal: number | null
  setsVisitante: number | null
  sets: SetPublico[]
  /** Participante que no se presentó, si lo hubo. */
  ausenteId: string | null
}

export type EntradaJornada = {
  numero: number
  fecha: string
  pabellonNombre: string
  pabellonDireccion: string | null
  partidos: EntradaPartido[]
}

export type EntradaFilaClasificacion = {
  participanteId: string
  posicion: number
  puntos: number
  jugados: number
  ganados: number
  perdidos: number
  ganados3: number
  ganados2: number
  perdidos1: number
  perdidos0: number
  setsFavor: number
  setsContra: number
  puntosFavor: number
  puntosContra: number
}

// ───────────────────────── Serializadores ─────────────────────────

export function serializarEdicion(e: EntradaEdicion): EdicionPublica {
  return {
    liga: { id: e.ligaId, nombre: e.ligaNombre },
    temporada: { id: e.temporadaId, nombre: e.temporadaNombre },
    reglas: {
      setsPartido: e.setsPartido,
      puntosSet: e.puntosSet,
      puntosSetDecisivo: e.puntosSetDecisivo,
      diferenciaMinima: e.diferenciaMinima,
      duracionPartidoMin: e.duracionPartidoMin,
    },
  }
}

function equipoPublico(equipos: Map<string, EntradaEquipo>, id: string): EquipoPublico {
  const e = equipos.get(id)
  return { id, nombre: e?.nombre ?? '', club: e?.clubNombre ?? '', escudo: e?.escudoUrl ?? null }
}

/** Ruta de la página pública del acta de un partido (feature #966), relativa al origen de la app. */
export function rutaActaPublica(partidoId: string): string {
  return `/liga/acta/${partidoId}`
}

/**
 * Estado de una jornada según sus partidos: `finalizada` si todos se han
 * jugado o anulado, `programada` si ninguno ha empezado y `en_juego` en
 * cualquier otro caso (alguno en curso, o unos jugados y otros pendientes).
 */
export function estadoJornada(partidos: Pick<EntradaPartido, 'estado'>[]): EstadoJornadaPublica {
  if (partidos.length > 0 && partidos.every((p) => p.estado === 'finalizado' || p.estado === 'no_jugado')) return 'finalizada'
  if (partidos.every((p) => p.estado === 'pendiente')) return 'programada'
  return 'en_juego'
}

/** Cruces de la liga solo ida y cuántos están ya programados (los anulados liberan el suyo). */
export function calendarioPublico(numeroEquipos: number, jornadas: EntradaJornada[]): CalendarioPublico {
  const programados = new Set(
    jornadas.flatMap((j) => j.partidos.filter((p) => p.estado !== 'no_jugado').map((p) => [p.localId, p.visitanteId].sort().join('|')))
  )
  return { crucesTotales: numeroEquipos > 1 ? (numeroEquipos * (numeroEquipos - 1)) / 2 : 0, crucesProgramados: programados.size }
}

export function serializarJornadas(edicion: EntradaEdicion, jornadas: EntradaJornada[], equipos: EntradaEquipo[]): RespuestaJornadas {
  const porId = new Map(equipos.map((e) => [e.id, e]))
  return {
    ...serializarEdicion(edicion),
    calendario: calendarioPublico(equipos.length, jornadas),
    jornadas: jornadas.map((j) => ({
      numero: j.numero,
      fecha: j.fecha,
      estado: estadoJornada(j.partidos),
      pabellon: { nombre: j.pabellonNombre, direccion: j.pabellonDireccion },
      partidos: j.partidos.map((p) => ({
        id: p.id,
        hora: p.hora,
        cancha: p.cancha,
        local: equipoPublico(porId, p.localId),
        visitante: equipoPublico(porId, p.visitanteId),
        estado: p.estado,
      })),
    })),
  }
}

/**
 * Solo los partidos finalizados con marcador; las jornadas sin ninguno salen
 * con la lista vacía. `origen` (protocolo y dominio de la app) construye la
 * URL absoluta del acta.
 */
export function serializarResultados(edicion: EntradaEdicion, jornadas: EntradaJornada[], equipos: EntradaEquipo[], origen: string): RespuestaResultados {
  const porId = new Map(equipos.map((e) => [e.id, e]))
  return {
    ...serializarEdicion(edicion),
    jornadas: jornadas.map((j) => ({
      numero: j.numero,
      fecha: j.fecha,
      resultados: j.partidos
        .filter((p) => p.estado === 'finalizado' && p.setsLocal !== null && p.setsVisitante !== null)
        .map((p) => ({
          id: p.id,
          local: equipoPublico(porId, p.localId),
          visitante: equipoPublico(porId, p.visitanteId),
          setsLocal: p.setsLocal as number,
          setsVisitante: p.setsVisitante as number,
          sets: p.sets.map((s) => ({ local: s.local, visitante: s.visitante })),
          acta: `${origen}${rutaActaPublica(p.id)}`,
          incomparecencia: p.ausenteId ? { ausente: p.ausenteId } : null,
        })),
    })),
  }
}

export function serializarClasificacion(
  edicion: EntradaEdicion,
  filas: EntradaFilaClasificacion[],
  equipos: EntradaEquipo[]
): RespuestaClasificacion {
  const porId = new Map(equipos.map((e) => [e.id, e]))
  return {
    ...serializarEdicion(edicion),
    clasificacion: filas.map((f) => ({
      posicion: f.posicion,
      equipo: equipoPublico(porId, f.participanteId),
      puntos: f.puntos,
      jugados: f.jugados,
      ganados: f.ganados,
      perdidos: f.perdidos,
      ganados3: f.ganados3,
      ganados2: f.ganados2,
      perdidos1: f.perdidos1,
      perdidos0: f.perdidos0,
      setsFavor: f.setsFavor,
      setsContra: f.setsContra,
      puntosFavor: f.puntosFavor,
      puntosContra: f.puntosContra,
    })),
  }
}

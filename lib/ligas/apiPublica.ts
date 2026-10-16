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

export type JornadaPublica = {
  numero: number
  /** `AAAA-MM-DD`. */
  fecha: string
  pabellon: { nombre: string; direccion: string | null }
  partidos: PartidoJornadaPublico[]
}

export type RespuestaJornadas = EdicionPublica & { jornadas: JornadaPublica[] }

export type SetPublico = { local: number; visitante: number }

export type ResultadoPublico = {
  id: string
  local: EquipoPublico
  visitante: EquipoPublico
  setsLocal: number
  setsVisitante: number
  /** Puntos de cada set jugado, desde el local. */
  sets: SetPublico[]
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

export type EntradaEquipo = { id: string; nombre: string; clubNombre: string }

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
  return { id, nombre: e?.nombre ?? '', club: e?.clubNombre ?? '' }
}

export function serializarJornadas(edicion: EntradaEdicion, jornadas: EntradaJornada[], equipos: EntradaEquipo[]): RespuestaJornadas {
  const porId = new Map(equipos.map((e) => [e.id, e]))
  return {
    ...serializarEdicion(edicion),
    jornadas: jornadas.map((j) => ({
      numero: j.numero,
      fecha: j.fecha,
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

/** Solo los partidos finalizados con marcador; las jornadas sin ninguno salen con la lista vacía. */
export function serializarResultados(edicion: EntradaEdicion, jornadas: EntradaJornada[], equipos: EntradaEquipo[]): RespuestaResultados {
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

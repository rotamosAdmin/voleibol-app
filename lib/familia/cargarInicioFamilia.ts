import type { HijoFamilia } from './obtenerHijosFamilia'
import { obtenerHoyFamilia, type ActividadHoyFamilia, type MiembroFamilia } from './obtenerHoyFamilia'
import { obtenerFichaDeportista } from '@/lib/deportista/obtenerFichaDeportista'
import {
  obtenerProximoEntrenamientoDeportista,
  type ProximoEntrenamientoDeportista,
} from '@/lib/deportista/obtenerProximoEntrenamientoDeportista'
import { obtenerProximoPartidoDeportista, type ProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import { obtenerMiSemanaDeportista, type DiaMiSemana } from '@/lib/deportista/obtenerMiSemanaDeportista'
import {
  obtenerCalendarioPartidosDeportista,
  type PartidoCalendarioDeportista,
} from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { obtenerClasificaciones, type ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'
import { obtenerResultados, type ResultadosDeEquipo } from '@/lib/competiciones/obtenerResultados'

/** Lo próximo de la familia, con el hijo al que corresponde (feature #1072). */
export type DeHijo<T> = { hijoId: string; hijoNombre: string; dato: T }

/** Detalle de la pestaña del hijo elegido: lo mismo que la vista Deportista. */
export type DetalleHijoFamilia = {
  dias: DiaMiSemana[]
  partidos: PartidoCalendarioDeportista[]
  clasificaciones: ClasificacionDeEquipo[]
  resultados: ResultadosDeEquipo[]
}

export type InicioFamilia = {
  hoy: ActividadHoyFamilia[]
  proximoEntrenamiento: DeHijo<ProximoEntrenamientoDeportista> | null
  proximoPartido: DeHijo<ProximoPartidoDeportista> | null
  /** `null` si el hijo elegido no tiene equipo. */
  detalle: DetalleHijoFamilia | null
}

/**
 * Datos de la pantalla de inicio de Familia (feature #1072): la parte común
 * de la familia (hoy y lo próximo de todos los hijos) y el detalle de un solo
 * hijo, el de la pestaña activa. El resto de hijos no carga su semana, sus
 * partidos ni su clasificación. Se llama dentro de `conLecturasAgrupadas`.
 *
 * `personaTutora` solo llega si la persona tutora es también deportista: sus
 * actividades entran en «Hoy», pero no en lo próximo (su detalle está en
 * «Mi actividad», feature #613).
 */
export async function cargarInicioFamilia({
  hijos,
  hijoActivo,
  personaTutora,
  inicioSemana,
  usuarioId,
}: {
  hijos: HijoFamilia[]
  hijoActivo: HijoFamilia | null
  personaTutora: { personaId: string; nombre: string } | null
  inicioSemana: string
  usuarioId: string
}): Promise<InicioFamilia> {
  const conEquipo = hijos.filter((h) => h.equipos.length > 0)
  const equiposDe = (h: HijoFamilia) => h.equipos.map((e) => e.id)

  const [miembroTutora, entrenamientos, partidos, detalle] = await Promise.all([
    personaTutora ? miembroDeTutora(personaTutora, usuarioId) : null,
    Promise.all(conEquipo.map((h) => obtenerProximoEntrenamientoDeportista(equiposDe(h), usuarioId, h.id))),
    Promise.all(conEquipo.map((h) => obtenerProximoPartidoDeportista(equiposDe(h), usuarioId, h.id))),
    hijoActivo && hijoActivo.equipos.length > 0 ? cargarDetalleHijo(hijoActivo, inicioSemana, usuarioId) : null,
  ])

  const miembros: MiembroFamilia[] = [
    ...(miembroTutora ? [miembroTutora] : []),
    ...conEquipo.map((h) => ({ personaId: h.id, nombre: h.nombre, equipoIds: equiposDe(h), deportistaId: h.id })),
  ]
  const hoy = await obtenerHoyFamilia(miembros, usuarioId)

  return {
    hoy,
    proximoEntrenamiento: elMasProximo(conEquipo, entrenamientos, (e) => `${e.fecha} ${e.horaInicio}`),
    proximoPartido: elMasProximo(conEquipo, partidos, (p) => new Date(p.fechaHora).toISOString()),
    detalle,
  }
}

async function miembroDeTutora(
  persona: { personaId: string; nombre: string },
  usuarioId: string
): Promise<MiembroFamilia | null> {
  const ficha = await obtenerFichaDeportista(persona.personaId, usuarioId)
  if (!ficha || ficha.equipos.length === 0) return null
  // Sin `deportistaId`: responde por sí misma, como en «Mi actividad».
  return { personaId: persona.personaId, nombre: persona.nombre, equipoIds: ficha.equipos.map((e) => e.id) }
}

async function cargarDetalleHijo(hijo: HijoFamilia, inicioSemana: string, usuarioId: string): Promise<DetalleHijoFamilia> {
  const equipoIds = hijo.equipos.map((e) => e.id)
  const [{ dias }, partidos, clasificaciones, resultados] = await Promise.all([
    obtenerMiSemanaDeportista(equipoIds, inicioSemana, usuarioId, hijo.id),
    obtenerCalendarioPartidosDeportista(equipoIds, usuarioId, hijo.id, { conConvocatoriasPuntuales: true }),
    obtenerClasificaciones(equipoIds, usuarioId),
    obtenerResultados(equipoIds, usuarioId),
  ])
  return { dias, partidos, clasificaciones, resultados }
}

/** El dato más cercano entre los de cada hijo (ordenable por `clave`), con el hijo al que corresponde. */
export function elMasProximo<T>(
  hijos: { id: string; nombre: string }[],
  datos: (T | null)[],
  clave: (dato: T) => string
): DeHijo<T> | null {
  let mejor: DeHijo<T> | null = null
  datos.forEach((dato, i) => {
    if (!dato) return
    if (!mejor || clave(dato) < clave(mejor.dato)) mejor = { hijoId: hijos[i].id, hijoNombre: hijos[i].nombre, dato }
  })
  return mejor
}

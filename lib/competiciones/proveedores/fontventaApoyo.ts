import { categoriaDeClave } from '@/lib/clasificacionEquipos'
import type { EstadoPartido } from '@/lib/estadosPartido'
import { construirFechaHora } from '@/lib/zonaHoraria'
import type { CampoConfiguracionOrganizador, ContextoOrganizador, PabellonExternoDTO } from './CompetitionProvider'
import { datoClubOrganizador } from './datoClubOrganizador'

export type ConfigFederacion = {
  /** Nombre en los mensajes de error y en `datoClubOrganizador` («FMVB»). */
  nombre: string
  /** Variable de entorno con la URL base de la API. */
  urlBaseEnv: string
  /** Campo de configuración con el id del club en la federación. */
  campoClubId: CampoConfiguracionOrganizador
}

export type DatosGrupo = {
  nombre: string
  division: string
  competicion: string
  // Nombre del tipo de competición (p. ej. "Federadas", "Copa CAM"): ya viene
  // en esta misma respuesta, no hace falta llamar aparte a getTiposCompeticion.
  tipoCompeticion: string
}

// Formas reducidas de la respuesta de cada nivel de la exploración en cascada
// del catálogo (Tipo→Competición→División→Fase→Grupo).
export type TipoCompeticion = { id: string; nombre: string }
export type Competicion = { id: string; nombre_comp: string }
export type Division = { id: string; nombre: string }
export type Fase = { id: string; nombre: string }
export type GrupoCompeticion = { id: string; nombre: string }

export type Jornada = {
  id: number
  numero: string
}

export type PartidoFederacion = {
  id: number
  fecha: string
  hora: string
  pabellon: string
  direccion: string
  equipo_local: string
  equipo_visitante: string
  clubLocalId: string
  clubVisitanteId: string
  finalizado: boolean
  esAplazado: boolean
  // Hora de Canarias, solo en los partidos cuyo local es canario (la RFEVB la
  // añade desde nov-2026; en el resto es `null`). Ver `horaDelPartido`.
  horaCanarias?: string | null
  // Solo presentes (y solo fiables) cuando `finalizado` es true.
  sets_local?: string
  sets_visitante?: string
  // Puntos por set, mismo criterio que sets_local/sets_visitante. Un set no
  // jugado (partido decidido en menos de 5) viene como "0"/"0", no ausente —
  // se descarta en `setsDetalle`, no aquí.
  puntos_local_juego_1?: string
  puntos_visitante_juego_1?: string
  puntos_local_juego_2?: string
  puntos_visitante_juego_2?: string
  puntos_local_juego_3?: string
  puntos_visitante_juego_3?: string
  puntos_local_juego_4?: string
  puntos_visitante_juego_4?: string
  puntos_local_juego_5?: string
  puntos_visitante_juego_5?: string
}

export type PartidoConJornada = PartidoFederacion & { jornadaNumero: string }

export type ClasificacionFila = {
  nombre: string
  posicion: string
  puntos: string
  jugados: string
  ganados: string
  perdidos: string
  // Desglose de la clasificación completa. La API también da empatados,
  // no_presentados y sanciones, que no se guardan (no aplican en voleibol / no
  // interesan).
  ganados3?: string
  ganados2?: string
  perdidos1?: string
  perdidos0?: string
  sets_a_favor?: string
  sets_en_contra?: string
  puntos_a_favor?: string
  puntos_en_contra?: string
  club_Id: string
}

export type PabellonClub = {
  id: number
  nombre: string
  poblacion: string
  direccion: string
  codigo_postal: string
}

export function quitarAcentos(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

// Las federaciones no separan categoría y género en campos fiables: el nombre
// de competición ("INFANTIL FEMENINO", "SUPERLIGA MASCULINA 2"...) es la única
// fuente consistente.
export function normalizarCategoria(nombreCompeticion: string): string | null {
  const sinGenero = quitarAcentos(nombreCompeticion)
    .toLowerCase()
    .replace(/femenin[oa]|masculin[oa]/g, '')
    .replace(/\s+/g, '')
  return categoriaDeClave(sinGenero)
}

export function normalizarGenero(nombreCompeticion: string): string | null {
  const clave = quitarAcentos(nombreCompeticion).toLowerCase()
  if (/femenin[oa]/.test(clave)) return 'femenino'
  if (/masculin[oa]/.test(clave)) return 'masculino'
  return null
}

/**
 * Temporada derivada del curso deportivo en curso (agosto-julio): la API no
 * expone un identificador de temporada explícito y solo tiene datos de la
 * actual, así que el `temporadaExterna` que recibe `listCompetitions` se
 * ignora a propósito y se usa siempre este valor calculado.
 */
export function temporadaFederacionActual(referencia: Date = new Date()): string {
  const anio = referencia.getUTCFullYear()
  const mes = referencia.getUTCMonth() + 1
  const inicio = mes >= 8 ? anio : anio - 1
  return `${inicio}-${inicio + 1}`
}

export function urlBaseFederacion(config: ConfigFederacion): string {
  const url = process.env[config.urlBaseEnv]
  if (!url) throw new Error(`Falta la variable de entorno ${config.urlBaseEnv} (URL base de la API de ${config.nombre}).`)
  return url
}

export function idClubFederacion(config: ConfigFederacion, contexto: ContextoOrganizador | undefined): string {
  return datoClubOrganizador(contexto, config.campoClubId, config.nombre) as string
}

export async function obtenerJSONFederacion<T>(config: ConfigFederacion, ruta: string, params: Record<string, string | number>): Promise<T> {
  const url = new URL(ruta, urlBaseFederacion(config))
  for (const [clave, valor] of Object.entries(params)) url.searchParams.set(clave, String(valor))
  const respuesta = await fetch(url.toString(), { headers: { Accept: 'application/json' } })
  if (!respuesta.ok) {
    throw new Error(`${config.nombre} respondió ${respuesta.status} en ${ruta}`)
  }
  const cuerpo = await respuesta.json()
  if (cuerpo?.Error?.HasError) {
    throw new Error(`${config.nombre} devolvió un error en ${ruta}: ${cuerpo.Error.Message ?? 'sin detalle'}`)
  }
  return cuerpo.content as T
}

/**
 * Escudo de un club por su id externo — fuera de la interfaz
 * `CompetitionProvider` (devuelve una imagen, no JSON) pero con la misma URL
 * base que el resto del adaptador. Lo usa el proxy `/api/escudos/...` para no
 * hotlinkear la federación desde el navegador.
 */
export async function obtenerEscudoFederacion(
  config: ConfigFederacion,
  clubIdExterno: string
): Promise<{ cuerpo: ArrayBuffer; contentType: string } | null> {
  const url = new URL('escudos/fotoEscudoClub', urlBaseFederacion(config))
  url.searchParams.set('Id', clubIdExterno)
  const respuesta = await fetch(url.toString())
  if (!respuesta.ok) return null
  return {
    cuerpo: await respuesta.arrayBuffer(),
    contentType: respuesta.headers.get('content-type') ?? 'image/png',
  }
}

/**
 * Pabellones del club en la federación — fuera de la interfaz
 * `CompetitionProvider` (es un concepto de club, no de competición). Los usa
 * el admin al marcar un pabellón propio como «sede de partidos» para importar
 * su dirección en vez de escribirla a mano.
 */
export async function obtenerPabellonesClubFederacion(config: ConfigFederacion, contexto: ContextoOrganizador): Promise<PabellonExternoDTO[]> {
  const pabellones = await obtenerPabellonesDeClub(config, idClubFederacion(config, contexto))
  return pabellones.map((p) => ({
    externalId: String(p.id),
    nombre: p.nombre,
    direccion: p.direccion || null,
    poblacion: p.poblacion || null,
    codigoPostal: p.codigo_postal || null,
  }))
}

/** `equipos/getPabellonesClub` en bruto, para quien necesite más que el DTO (p. ej. el código postal). */
export function obtenerPabellonesDeClub(config: ConfigFederacion, clubId: string): Promise<PabellonClub[]> {
  return obtenerJSONFederacion<PabellonClub[]>(config, 'equipos/getPabellonesClub', { clubId })
}

const RE_HORA_PRINCIPAL = /^\s*(\d{1,2}):(\d{2})/

/**
 * Hora (HH:MM) de un partido a partir del campo `hora` de la API: "H:mm", sin
 * cero a la izquierda. En los partidos con local canario la RFEVB añade la
 * equivalente en la península: «12:00 (13:00 en la Península)». La hora
 * principal, la primera, es siempre la del pabellón donde se juega; la del
 * paréntesis se ignora. `null` si no hay una hora reconocible.
 */
export function horaDelPartido(hora: string): string | null {
  const coincidencia = RE_HORA_PRINCIPAL.exec(hora ?? '')
  return coincidencia ? `${coincidencia[1].padStart(2, '0')}:${coincidencia[2]}` : null
}

/**
 * El partido trae su hora en hora de Canarias: la API da `horaCanarias` o
 * añade la de la península entre paréntesis. Es más fiable que deducirlo del
 * código postal de los pabellones del local.
 */
export function horaEnCanarias(p: Pick<PartidoFederacion, 'hora' | 'horaCanarias'>): boolean {
  return Boolean(p.horaCanarias) || /\ben la pen[ií]nsula\b/i.test(p.hora ?? '')
}

// fecha: "DD/MM/YYYY", hora: "H:mm" (sin cero a la izquierda, con sufijo de la
// península en los locales canarios; ver `horaDelPartido`) — formato propio del
// backend, distinto del YYYY-MM-DD/HH:MM que espera construirFechaHora.
export function fechaHoraISO(fecha: string, hora: string, zona: string): string {
  const [dia, mes, anio] = fecha.split('/')
  const horaHHMM = horaDelPartido(hora)
  if (!horaHHMM) throw new Error(`Hora de partido no reconocida en la API de la federación: «${hora}».`)
  return construirFechaHora(zona, `${anio}-${mes}-${dia}`, horaHHMM)
}

export function numeroONulo(valor: string | undefined): number | null {
  if (valor === undefined || valor === '') return null
  const n = Number(valor)
  return Number.isFinite(n) ? n : null
}

// Desglose de puntos por set, normalizado a la perspectiva del equipo propio
// igual que sets_local/sets_visitante. Un set "0"-"0" no es un resultado real
// (un set no puede acabar así) — es como la API representa un set que no se
// llegó a jugar (partido decidido en menos de 5), así que se descarta en vez
// de mostrar un quinto set fantasma.
export function setsDetalle(p: PartidoFederacion, esLocal: boolean): { favor: number; contra: number }[] | null {
  const pares: [string | undefined, string | undefined][] = [
    [p.puntos_local_juego_1, p.puntos_visitante_juego_1],
    [p.puntos_local_juego_2, p.puntos_visitante_juego_2],
    [p.puntos_local_juego_3, p.puntos_visitante_juego_3],
    [p.puntos_local_juego_4, p.puntos_visitante_juego_4],
    [p.puntos_local_juego_5, p.puntos_visitante_juego_5],
  ]

  const sets = pares.flatMap(([localStr, visitanteStr]) => {
    const local = numeroONulo(localStr)
    const visitante = numeroONulo(visitanteStr)
    if (local === null || visitante === null) return []
    if (local === 0 && visitante === 0) return []
    return [esLocal ? { favor: local, contra: visitante } : { favor: visitante, contra: local }]
  })

  return sets.length > 0 ? sets : null
}

// Estado: la API no expone un campo directo, se deriva de
// "hora"/"finalizado"/"esAplazado". "hora" a las 00:00 significa que la
// federación todavía no ha programado el partido y prevalece sobre los otros
// dos campos.
export function sinProgramar(p: PartidoFederacion): boolean {
  return horaDelPartido(p.hora) === '00:00'
}

export function estadoPartido(p: PartidoFederacion): EstadoPartido {
  if (sinProgramar(p)) return 'pendiente_programacion'
  if (p.finalizado) return 'finalizado'
  if (p.esAplazado) return 'aplazado'
  return 'confirmado'
}

/** Zona horaria de la hora de cada partido, según lo que sepa cada federación. */
export type ZonaDeLosPartidos = (partidos: PartidoFederacion[]) => Promise<(partido: PartidoFederacion) => string>

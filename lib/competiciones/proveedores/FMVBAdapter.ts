import { categoriaDeClave } from '@/lib/clasificacionEquipos'
import type { EstadoPartido } from '@/lib/estadosPartido'
import { construirFechaHora } from '@/lib/zonaHoraria'
import type {
  CampoConfiguracionOrganizador,
  ClasificacionDTO,
  CompeticionCatalogoDTO,
  CompetitionProvider,
  CompetitionRef,
  ContextoOrganizador,
  FixtureDTO,
  OpcionCatalogoExterno,
  PabellonExternoDTO,
  PartidoCompeticionDTO,
  ResultadoDTO,
} from './CompetitionProvider'
import { datoClubOrganizador } from './datoClubOrganizador'

/**
 * La FMVB (Comunidad de Madrid) publica la hora de Madrid: se interpreta en
 * esa zona, no en la del club (Ajustes › General), para guardar el instante
 * real del partido.
 */
const ZONA_FMVB = 'Europe/Madrid'

// Adaptador contra la API de la Federación Madrileña de Voleibol (issue
// #360, Fase B del análisis #356) — primer CompetitionProvider real, contra
// una API de terceros no versionada por nosotros. Payloads inspeccionados a
// mano contra intranet.fmvoley.com (documentación de la issue #360) el
// 2026-09-22; si la federación cambia la forma de su respuesta, este
// adaptador rompe hasta que se actualice.
//
// La API no requiere autenticación (confirmado por el usuario en el plan de
// la #360): solo hace falta la URL base, por variable de entorno, y el id de
// club en el sistema de FMVB — nunca hardcodeado, porque cada club que use la
// app tendrá un id de FMVB distinto (mismo criterio que la techdebt
// #240/#241). Desde la feature #751 ese id es un dato del organizador en cada
// temporada (`temporada_organizadores`), que el adaptador recibe al
// construirse.
const URL_BASE_ENV = 'FMVB_API_BASE_URL'

const CAMPO_CLUB_ID: CampoConfiguracionOrganizador = {
  clave: 'clubId',
  etiqueta: 'Id del club en FMVB',
  tipo: 'entero',
  obligatorio: true,
  ayuda: 'Número que identifica al club en la intranet de la federación.',
}

type EquipoClubFMVB = {
  grupoId: number
}

type DatosGrupoFMVB = {
  nombre: string
  division: string
  competicion: string
  // Issue #501: nombre del tipo de competición de FMVB (p. ej. "Federadas",
  // "Copa CAM") — ya viene en esta misma respuesta, así que no hace falta
  // llamar aparte a getTiposCompeticion/getCompeticiones.
  tipoCompeticion: string
}

// Issue #524: formas reducidas de la respuesta de cada nivel de la
// exploración en cascada del catálogo completo — capturadas del propio JS
// público de fmvoley.com/clasificaciones-y-resultados (mismos endpoints que
// usa su selector Tipo→Competición→División→Fase→Grupo).
type TipoCompeticionFMVB = { id: string; nombre: string }
type CompeticionFMVB = { id: string; nombre_comp: string }
type DivisionFMVB = { id: string; nombre: string }
type FaseFMVB = { id: string; nombre: string }
type GrupoCompeticionFMVB = { id: string; nombre: string }

type JornadaFMVB = {
  id: number
  numero: string
}

type PartidoFMVB = {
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
  // Solo presentes (y solo fiables) cuando `finalizado` es true — issue #467.
  sets_local?: string
  sets_visitante?: string
  // Puntos por set, mismo criterio que sets_local/sets_visitante — issue
  // #488. Un set no jugado (partido decidido en menos de 5) viene como
  // "0"/"0", no ausente — se descarta en setsDetalleFMVB, no aquí.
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

type DatosPartidoFMVB = { imagenActa?: string | null }

type PartidoConJornada = PartidoFMVB & { jornadaNumero: string }

type ClasificacionFilaFMVB = {
  nombre: string
  posicion: string
  puntos: string
  jugados: string
  ganados: string
  perdidos: string
  // Feature #742: desglose de la clasificación completa. La API también da
  // empatados, no_presentados y sanciones, que no se guardan (no aplican
  // en voleibol / no interesan).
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

function quitarAcentos(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

// FMVB no separa categoría y género en campos fiables (el campo "genero" de
// getEquiposByClubDeVoley viene vacío en la mayoría de los equipos vistos):
// el nombre de competición ("INFANTIL FEMENINO", "SENIOR FEMENINO ", "Copa
// CAM Femenina"...) es la única fuente consistente, igual que ya advierte la
// documentación de la API en la issue #360 sobre el campo "nombre completo".
function normalizarCategoria(nombreCompeticion: string): string | null {
  const sinGenero = quitarAcentos(nombreCompeticion)
    .toLowerCase()
    .replace(/femenin[oa]|masculin[oa]/g, '')
    .replace(/\s+/g, '')
  return categoriaDeClave(sinGenero)
}

function normalizarGenero(nombreCompeticion: string): string | null {
  const clave = quitarAcentos(nombreCompeticion).toLowerCase()
  if (/femenin[oa]/.test(clave)) return 'femenino'
  if (/masculin[oa]/.test(clave)) return 'masculino'
  return null
}

// Temporada derivada del curso deportivo en curso (agosto-julio), decisión
// tomada con el usuario en el plan de la #360: la API de FMVB no expone un
// identificador de temporada explícito (se infiere por las fechas de
// jornada) y solo tiene datos de la temporada actual, así que el parámetro
// `temporadaExterna` que recibe `listCompetitions` se ignora a propósito y
// se usa siempre este valor calculado.
export function temporadaFMVBActual(referencia: Date = new Date()): string {
  const anio = referencia.getUTCFullYear()
  const mes = referencia.getUTCMonth() + 1
  const inicio = mes >= 8 ? anio : anio - 1
  return `${inicio}-${inicio + 1}`
}

function urlBase(): string {
  const url = process.env[URL_BASE_ENV]
  if (!url) throw new Error(`Falta la variable de entorno ${URL_BASE_ENV} (URL base de la API de FMVB).`)
  return url
}

function idClub(contexto: ContextoOrganizador | undefined): string {
  return datoClubOrganizador(contexto, CAMPO_CLUB_ID, 'FMVB') as string
}

async function obtenerJSON<T>(ruta: string, params: Record<string, string | number>): Promise<T> {
  const url = new URL(ruta, urlBase())
  for (const [clave, valor] of Object.entries(params)) url.searchParams.set(clave, String(valor))
  const respuesta = await fetch(url.toString(), { headers: { Accept: 'application/json' } })
  if (!respuesta.ok) {
    throw new Error(`FMVB respondió ${respuesta.status} en ${ruta}`)
  }
  const cuerpo = await respuesta.json()
  if (cuerpo?.Error?.HasError) {
    throw new Error(`FMVB devolvió un error en ${ruta}: ${cuerpo.Error.Message ?? 'sin detalle'}`)
  }
  return cuerpo.content as T
}

// fecha: "DD/MM/YYYY", hora: "H:mm" (sin cero a la izquierda) — formato
// propio de FMVB, distinto del YYYY-MM-DD/HH:MM que espera construirFechaHora.
function fechaHoraISOFMVB(fecha: string, hora: string): string {
  const [dia, mes, anio] = fecha.split('/')
  const [h, m] = hora.split(':')
  return construirFechaHora(ZONA_FMVB, `${anio}-${mes}-${dia}`, `${h.padStart(2, '0')}:${m.padStart(2, '0')}`)
}

function numeroONulo(valor: string | undefined): number | null {
  if (valor === undefined || valor === '') return null
  const n = Number(valor)
  return Number.isFinite(n) ? n : null
}

// Desglose de puntos por set (issue #488), normalizado a la perspectiva del
// equipo propio igual que sets_local/sets_visitante. Un set "0"-"0" no es un
// resultado real (un set no puede acabar así) — es como FMVB representa un
// set que no se llegó a jugar (partido decidido en menos de 5), así que se
// descarta en vez de mostrar un quinto set fantasma.
function setsDetalleFMVB(p: PartidoFMVB, esLocal: boolean): { favor: number; contra: number }[] | null {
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

/**
 * Feature #860: `getPartido` da el acta como un `<a href='…'>Ver Acta</a>`
 * (acta electrónica: `Public/ResumenPartido.aspx?Id=…`; de imagen:
 * `api/ImagenActa/imagenActaPartido?Id=…`). Se devuelve solo el `href`, y solo
 * si es http(s) del mismo servidor que la API: es texto de un tercero que
 * acaba como enlace en la app.
 */
export function enlaceActaFMVB(imagenActa: string | null | undefined, urlBaseApi: string): string | null {
  const href = /href\s*=\s*(['"])(.*?)\1/i.exec(imagenActa ?? '')?.[2]
  if (!href) return null
  try {
    const enlace = new URL(href.replace(/&amp;/g, '&'), urlBaseApi)
    if (enlace.protocol !== 'https:' && enlace.protocol !== 'http:') return null
    if (enlace.host !== new URL(urlBaseApi).host) return null
    return enlace.toString()
  } catch {
    return null
  }
}

// Mapeo de estado (issue #391): FMVB no expone un campo de estado directo,
// hay que derivarlo de "hora"/"finalizado"/"esAplazado". "hora" a las 00:00
// significa que la federación todavía no ha programado el partido (mismo
// criterio que el filtro por "pabellon" vacío de getFixtures) y prevalece
// sobre los otros dos campos.
function sinProgramarFMVB(p: PartidoFMVB): boolean {
  return p.hora === '0:00'
}

function estadoPartidoFMVB(p: PartidoFMVB): EstadoPartido {
  if (sinProgramarFMVB(p)) return 'pendiente_programacion'
  if (p.finalizado) return 'finalizado'
  if (p.esAplazado) return 'aplazado'
  return 'confirmado'
}

// Escudo de un club de FMVB por su id externo (issue #460) — endpoint fuera
// de la interfaz CompetitionProvider (devuelve una imagen, no JSON, así que
// no encaja en `obtenerJSON`) pero comparte `urlBase()` con el resto del
// adaptador. Usado por la ruta de proxy `app/api/escudos/[clubIdExterno]`
// para no hotlinkear `intranet.fmvoley.com` directamente desde el navegador.
export async function obtenerEscudoFMVB(clubIdExterno: string): Promise<{ cuerpo: ArrayBuffer; contentType: string } | null> {
  const url = new URL('escudos/fotoEscudoClub', urlBase())
  url.searchParams.set('Id', clubIdExterno)
  const respuesta = await fetch(url.toString())
  if (!respuesta.ok) return null
  return {
    cuerpo: await respuesta.arrayBuffer(),
    contentType: respuesta.headers.get('content-type') ?? 'image/png',
  }
}

type PabellonClubFMVB = {
  id: number
  nombre: string
  poblacion: string
  direccion: string
  codigo_postal: string
}

// Pabellones del club en FMVB (issue #509) — fuera de la interfaz
// CompetitionProvider, mismo criterio que obtenerEscudoFMVB: no es un
// concepto de competición, es de club. Usado por el admin al marcar un
// pabellón propio como "sede de partidos" para importar su dirección en vez
// de escribirla a mano.
export async function obtenerPabellonesClubFMVB(contexto: ContextoOrganizador): Promise<PabellonExternoDTO[]> {
  const pabellones = await obtenerJSON<PabellonClubFMVB[]>('equipos/getPabellonesClub', { clubId: idClub(contexto) })
  return pabellones.map((p) => ({
    externalId: String(p.id),
    nombre: p.nombre,
    direccion: p.direccion || null,
    poblacion: p.poblacion || null,
    codigoPostal: p.codigo_postal || null,
  }))
}

export class FMVBAdapter implements CompetitionProvider {
  // Feature #750: datos del club por temporada; feature #751: los recibe al
  // construirse. Sin contexto (exploración del catálogo, campos de la
  // pantalla de Temporadas) solo fallan los métodos que piden el id del club.
  readonly camposConfiguracion: readonly CampoConfiguracionOrganizador[] = [CAMPO_CLUB_ID]
  readonly escudoOrganizador = '/organizadores/fmvb.png'

  constructor(private readonly contexto?: ContextoOrganizador) {}

  // getFixtures/getResults comparten el mismo fetch de jornadas+partidos —
  // CompetitionService las llama juntas (Promise.all en
  // sincronizarCompeticion) y esta caché evita duplicar ~22 peticiones por
  // sincronización (una liga federada suele tener 22 jornadas).
  private readonly cachePartidos = new Map<string, Promise<PartidoConJornada[]>>()

  private async partidosDelGrupo(grupoId: string): Promise<PartidoConJornada[]> {
    let promesa = this.cachePartidos.get(grupoId)
    if (!promesa) {
      promesa = (async () => {
        const jornadas = await obtenerJSON<JornadaFMVB[]>('competiciones/getJornadasGrupo', { grupoId })
        const porJornada = await Promise.all(
          jornadas.map(async (jornada) => {
            const partidos = await obtenerJSON<PartidoFMVB[]>('competiciones/getPartidosByJornada', {
              jornadaId: jornada.id,
            })
            return partidos.map((p): PartidoConJornada => ({ ...p, jornadaNumero: jornada.numero }))
          })
        )
        return porJornada.flat()
      })()
      this.cachePartidos.set(grupoId, promesa)
    }
    return promesa
  }

  // Alcance decidido con el usuario en el plan de la #360: solo los grupos
  // en los que compite algún equipo del club propio (vía
  // getEquiposByClubDeVoley), no el catálogo completo de la federación —
  // es lo único que un admin necesita para enlazar sus propios equipos.
  async listCompetitions(_temporadaExterna: string): Promise<CompeticionCatalogoDTO[]> {
    const equipos = await obtenerJSON<EquipoClubFMVB[]>('equipos/getEquiposByClubDeVoley', { clubId: idClub(this.contexto) })
    const gruposUnicos = [...new Set(equipos.map((e) => e.grupoId))]
    const temporadaExterna = temporadaFMVBActual()

    return Promise.all(
      gruposUnicos.map(async (grupoId): Promise<CompeticionCatalogoDTO> => {
        const datos = await obtenerJSON<DatosGrupoFMVB>('competiciones/getDatosGrupoCompeticion', { grupoId })
        return {
          externalId: String(grupoId),
          temporadaExterna,
          categoria: normalizarCategoria(datos.competicion),
          genero: normalizarGenero(datos.competicion),
          division: datos.division || null,
          grupo: datos.nombre || null,
          tipoCompeticion: datos.tipoCompeticion || null,
        }
      })
    )
  }

  // Issue #524: búsqueda directa de un grupo por su id externo, vía de
  // escape cuando getEquiposByClubDeVoley no lo trae en listCompetitions()
  // (la relación equipo↔club↔grupo de FMVB puede faltar aunque el club sí
  // compita ahí, el caso descrito en la issue). Mismo endpoint que ya usa
  // listCompetitions() por cada grupo, aquí para uno solo que el admin ya
  // conoce. Comprobado contra la API real: un grupoId inexistente responde
  // 200 con `nombre`/`competicion`/etc. a `null` (sin marcar Error.HasError),
  // no un 404 — por eso se detecta por `nombre` ausente, no por el status.
  async buscarPorId(externalId: string): Promise<CompeticionCatalogoDTO | null> {
    const datos = await obtenerJSON<DatosGrupoFMVB>('competiciones/getDatosGrupoCompeticion', { grupoId: externalId })
    if (!datos.nombre) return null
    return {
      externalId,
      temporadaExterna: temporadaFMVBActual(),
      categoria: normalizarCategoria(datos.competicion),
      genero: normalizarGenero(datos.competicion),
      division: datos.division || null,
      grupo: datos.nombre || null,
      tipoCompeticion: datos.tipoCompeticion || null,
    }
  }

  // Issue #524: exploración en cascada del catálogo completo, mismos 4
  // endpoints y orden que el propio selector Tipo→Competición→División→Fase→
  // Grupo de fmvoley.com/clasificaciones-y-resultados (getTiposCompeticion ya
  // se usa en listCompetitions()/buscarPorId() vía getDatosGrupoCompeticion,
  // pero no está expuesto como método propio hasta ahora).
  async listarTiposCatalogo(): Promise<OpcionCatalogoExterno[]> {
    const tipos = await obtenerJSON<TipoCompeticionFMVB[]>('competiciones/getTiposCompeticion', {})
    return tipos.map((t) => ({ id: String(t.id), nombre: t.nombre }))
  }

  async listarCompeticionesDeTipo(tipoId: string): Promise<OpcionCatalogoExterno[]> {
    const competiciones = await obtenerJSON<CompeticionFMVB[]>('competiciones/getCompeticiones', { tipoCompeticionId: tipoId })
    return competiciones.map((c) => ({ id: String(c.id), nombre: c.nombre_comp.trim() }))
  }

  // El nombre del endpoint ("competiciones por temporada") es el de la
  // propia API de FMVB, pero lo que devuelve es el nivel de "división"
  // (comprobado: para competicionId=24679 "SENIOR MASCULINO" da "1ª DIVISIÓN
  // AUT. PREFERENTE"/"2ª DIVISIÓN AUT. PREFERENTE"/...) — su `id` es el que
  // pide después `listarFasesDeDivision` como `competicionTemporadaId`.
  async listarDivisionesDeCompeticion(competicionId: string): Promise<OpcionCatalogoExterno[]> {
    const divisiones = await obtenerJSON<DivisionFMVB[]>('competiciones/getCompeticionesTemporada', { competicionId })
    return divisiones.map((d) => ({ id: String(d.id), nombre: d.nombre }))
  }

  async listarFasesDeDivision(divisionId: string): Promise<OpcionCatalogoExterno[]> {
    const fases = await obtenerJSON<FaseFMVB[]>('competiciones/getFasesCompeticion', { competicionTemporadaId: divisionId })
    return fases.map((f) => ({ id: String(f.id), nombre: f.nombre }))
  }

  // Último nivel: el `id` de cada grupo es el `grupoId`/`external_id` real
  // que resuelve después `buscarPorId()`.
  async listarGruposDeFase(faseId: string): Promise<OpcionCatalogoExterno[]> {
    const grupos = await obtenerJSON<GrupoCompeticionFMVB[]>('competiciones/getGruposCompeticion', { faseId })
    return grupos.map((g) => ({ id: String(g.id), nombre: g.nombre }))
  }

  async getFixtures(ref: CompetitionRef): Promise<FixtureDTO[]> {
    const miClubId = idClub(this.contexto)
    const partidos = await this.partidosDelGrupo(ref.externalId)
    return partidos
      .filter((p) => p.clubLocalId === miClubId || p.clubVisitanteId === miClubId)
      // FMVB crea el partido en el calendario sin hora ni pabellón hasta
      // ~2 semanas antes del encuentro (documentación de la API en la
      // issue #360), con la fecha de referencia de la jornada y hora "0:00".
      // Hasta la feature #689 se descartaba y solo se veían las 2-3
      // jornadas siguientes; ahora se carga marcado como fecha por
      // confirmar y una sincronización posterior le pone fecha real.
      .map((p): FixtureDTO => {
        const esLocal = p.clubLocalId === miClubId
        // Feature #634: el pabellón del feed se guarda también de local —
        // un partido sincronizado no tiene cancha propia (`eventos.cancha_id`
        // nulo) y sin esto se quedaba sin lugar en todas las ventanas.
        // Feature #689: sin pabellón todavía (partido sin programar), `null`.
        const lugar = [p.pabellon, p.direccion].filter(Boolean).join(', ') || null
        return {
          externalId: String(p.id),
          rival: (esLocal ? p.equipo_visitante : p.equipo_local).trim(),
          fechaHoraISO: fechaHoraISOFMVB(p.fecha, p.hora),
          esLocal,
          jornada: p.jornadaNumero,
          lugar,
          clubIdExterno: miClubId,
          rivalClubIdExterno: esLocal ? p.clubVisitanteId : p.clubLocalId,
          fechaPorConfirmar: sinProgramarFMVB(p),
        }
      })
  }

  async getResults(ref: CompetitionRef): Promise<ResultadoDTO[]> {
    const miClubId = idClub(this.contexto)
    const partidos = await this.partidosDelGrupo(ref.externalId)
    return partidos
      .filter((p) => p.clubLocalId === miClubId || p.clubVisitanteId === miClubId)
      .map((p): ResultadoDTO => {
        const estado = estadoPartidoFMVB(p)
        if (estado !== 'finalizado') return { externalId: String(p.id), estado }

        const esLocal = p.clubLocalId === miClubId
        const setsLocal = numeroONulo(p.sets_local)
        const setsVisitante = numeroONulo(p.sets_visitante)
        const detalleSets = setsDetalleFMVB(p, esLocal)
        return {
          externalId: String(p.id),
          estado,
          setsFavor: esLocal ? setsLocal : setsVisitante,
          setsContra: esLocal ? setsVisitante : setsLocal,
          ...(detalleSets && { detalleSets }),
        }
      })
  }

  // Feature #868: todos los partidos del grupo, con local y visitante tal cual.
  async getCompetitionMatches(ref: CompetitionRef): Promise<PartidoCompeticionDTO[]> {
    const partidos = await this.partidosDelGrupo(ref.externalId)
    return partidos.map((p): PartidoCompeticionDTO => {
      const estado = estadoPartidoFMVB(p)
      const base: PartidoCompeticionDTO = {
        externalId: String(p.id),
        jornada: p.jornadaNumero,
        fechaHoraISO: fechaHoraISOFMVB(p.fecha, p.hora),
        fechaPorConfirmar: sinProgramarFMVB(p),
        localNombre: p.equipo_local.trim(),
        localClubIdExterno: p.clubLocalId || null,
        visitanteNombre: p.equipo_visitante.trim(),
        visitanteClubIdExterno: p.clubVisitanteId || null,
        estado,
      }
      if (estado !== 'finalizado') return base
      const detalle = setsDetalleFMVB(p, true)
      return {
        ...base,
        setsLocal: numeroONulo(p.sets_local),
        setsVisitante: numeroONulo(p.sets_visitante),
        ...(detalle && { detalleSets: detalle.map((s) => ({ local: s.favor, visitante: s.contra })) }),
      }
    })
  }

  async obtenerActa(externalId: string): Promise<string | null> {
    const datos = await obtenerJSON<DatosPartidoFMVB>('competiciones/getPartido', { partidoId: externalId })
    return enlaceActaFMVB(datos?.imagenActa, urlBase())
  }

  async getStandings(ref: CompetitionRef): Promise<ClasificacionDTO[]> {
    const miClubId = idClub(this.contexto)
    const filas = await obtenerJSON<ClasificacionFilaFMVB[]>('competiciones/getClasificacionGrupo', {
      grupoId: ref.externalId,
    })
    return filas.map((f) => {
      const clubIdExterno = f.club_Id ? String(f.club_Id) : null
      return {
        equipoNombre: f.nombre.trim(),
        posicion: numeroONulo(f.posicion),
        puntos: numeroONulo(f.puntos),
        partidosJugados: numeroONulo(f.jugados),
        partidosGanados: numeroONulo(f.ganados),
        partidosPerdidos: numeroONulo(f.perdidos),
        partidosGanados3: numeroONulo(f.ganados3),
        partidosGanados2: numeroONulo(f.ganados2),
        partidosPerdidos1: numeroONulo(f.perdidos1),
        partidosPerdidos0: numeroONulo(f.perdidos0),
        setsFavor: numeroONulo(f.sets_a_favor),
        setsContra: numeroONulo(f.sets_en_contra),
        puntosFavor: numeroONulo(f.puntos_a_favor),
        puntosContra: numeroONulo(f.puntos_en_contra),
        // Issue #477: id de club de FMVB por fila, para el escudo y para
        // identificar el equipo propio comparando ids (como ya hace esLocal
        // en getFixtures) en vez de por nombre.
        clubIdExterno,
        esEquipoPropio: clubIdExterno === miClubId,
      }
    })
  }
}

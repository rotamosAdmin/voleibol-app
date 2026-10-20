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
 * La RFEVB publica la hora local del pabellón donde se juega, que es el del
 * club local: la de Canarias para un local canario, la de la península para
 * el resto (Baleares, Ceuta y Melilla incluidas). Se sabe por el código
 * postal de los pabellones del club local (35 Las Palmas, 38 Santa Cruz de
 * Tenerife), porque el partido no lo trae. No depende de la zona del club
 * (Ajustes › General).
 */
const ZONA_PENINSULA = 'Europe/Madrid'
const ZONA_CANARIAS = 'Atlantic/Canary'
const RE_CODIGO_POSTAL_CANARIAS = /^(35|38)\d{3}$/

// Adaptador contra la API de la Real Federación Española de Voleibol (issue
// #505) — segundo CompetitionProvider real, del mismo proveedor de software
// que FMVBAdapter.ts (rfevb.fontventa.com, mismo backend que
// intranet.fmvoley.com) y con una forma de payload prácticamente idéntica,
// confirmado consultando la API real (no solo la documentación de la issue
// original) el 2026-09-29: mismos nombres de campo en
// getDatosGrupoCompeticion/getPartidosByJornada/getClasificacionGrupo. Si la
// federación cambia la forma de su respuesta, este adaptador rompe hasta que
// se actualice, igual que FMVBAdapter.
//
// La API no requiere autenticación, igual que FMVB: solo hace falta la URL
// base, por variable de entorno, y el id de club en el sistema de RFEVB —
// nunca hardcodeado, mismo criterio que FMVBAdapter. Desde la feature #751
// es un dato del organizador en cada temporada (`temporada_organizadores`),
// que el adaptador recibe al construirse.
const URL_BASE_ENV = 'RFEVB_API_BASE_URL'

const CAMPO_CLUB_ID: CampoConfiguracionOrganizador = {
  clave: 'clubId',
  etiqueta: 'Id del club en RFEVB',
  tipo: 'entero',
  obligatorio: true,
  ayuda: 'Número que identifica al club en el sistema de la federación.',
}

// RFEVB no tiene un endpoint equivalente a getEquiposByClubDeVoley (de
// FMVB) para descubrir en qué grupos participa el club — comprobado al
// abordar la #505, no solo "no documentado". Mientras no se encuentre esa
// vía, listCompetitions() se alimenta de esta lista de ids de grupo
// conocidos, mantenida a mano por el admin cada temporada (decisión tomada
// con el usuario en el plan de la #505; por temporada desde la #750/#751) —
// mismo criterio "por club, nunca hardcodeado" que el id del club, pero aquí
// es una lista porque no hay un solo id que la resuelva.
const CAMPO_GRUPOS_IDS: CampoConfiguracionOrganizador = {
  clave: 'gruposIds',
  etiqueta: 'Ids de grupo',
  tipo: 'listaEnteros',
  obligatorio: true,
  ayuda: 'Grupos de RFEVB en los que participa el club esta temporada, separados por comas.',
}

type DatosGrupoRFEVB = {
  nombre: string
  division: string
  competicion: string
  tipoCompeticion: string
}

// Issue #524: mismos 4 niveles de exploración en cascada que FMVBAdapter
// (mismo backend, mismo shape de respuesta, confirmado contra la API real).
type TipoCompeticionRFEVB = { id: string; nombre: string }
type CompeticionRFEVB = { id: string; nombre_comp: string }
type DivisionRFEVB = { id: string; nombre: string }
type FaseRFEVB = { id: string; nombre: string }
type GrupoCompeticionRFEVB = { id: string; nombre: string }

type JornadaRFEVB = {
  id: number
  numero: string
}

type PartidoRFEVB = {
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
  sets_local?: string
  sets_visitante?: string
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

type PartidoConJornada = PartidoRFEVB & { jornadaNumero: string }

type ClasificacionFilaRFEVB = {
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

// Mismo criterio que FMVBAdapter.normalizarCategoria: el nombre de
// competición ("SUPERLIGA FEMENINA 2", "SUPERLIGA MASCULINA 2"...) es la
// única fuente consistente de categoría/género.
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

// Temporada derivada del curso deportivo en curso (agosto-julio), mismo
// criterio que FMVBAdapter.temporadaFMVBActual: RFEVB tampoco expone un
// identificador de temporada explícito y solo tiene datos de la temporada
// actual, así que el parámetro `temporadaExterna` que recibe
// `listCompetitions` se ignora a propósito.
export function temporadaRFEVBActual(referencia: Date = new Date()): string {
  const anio = referencia.getUTCFullYear()
  const mes = referencia.getUTCMonth() + 1
  const inicio = mes >= 8 ? anio : anio - 1
  return `${inicio}-${inicio + 1}`
}

function urlBase(): string {
  const url = process.env[URL_BASE_ENV]
  if (!url) throw new Error(`Falta la variable de entorno ${URL_BASE_ENV} (URL base de la API de RFEVB).`)
  return url
}

function idClub(contexto: ContextoOrganizador | undefined): string {
  return datoClubOrganizador(contexto, CAMPO_CLUB_ID, 'RFEVB') as string
}

function idsGrupos(contexto: ContextoOrganizador | undefined): string[] {
  return datoClubOrganizador(contexto, CAMPO_GRUPOS_IDS, 'RFEVB') as string[]
}

async function obtenerJSON<T>(ruta: string, params: Record<string, string | number>): Promise<T> {
  const url = new URL(ruta, urlBase())
  for (const [clave, valor] of Object.entries(params)) url.searchParams.set(clave, String(valor))
  const respuesta = await fetch(url.toString(), { headers: { Accept: 'application/json' } })
  if (!respuesta.ok) {
    throw new Error(`RFEVB respondió ${respuesta.status} en ${ruta}`)
  }
  const cuerpo = await respuesta.json()
  if (cuerpo?.Error?.HasError) {
    throw new Error(`RFEVB devolvió un error en ${ruta}: ${cuerpo.Error.Message ?? 'sin detalle'}`)
  }
  return cuerpo.content as T
}

// fecha: "DD/MM/YYYY", hora: "H:mm" — mismo formato que FMVB (mismo backend),
// en la zona del pabellón (`zonaDeLosPartidos`).
function fechaHoraISORFEVB(fecha: string, hora: string, zona: string): string {
  const [dia, mes, anio] = fecha.split('/')
  const [h, m] = hora.split(':')
  return construirFechaHora(zona, `${anio}-${mes}-${dia}`, `${h.padStart(2, '0')}:${m.padStart(2, '0')}`)
}

function numeroONulo(valor: string | undefined): number | null {
  if (valor === undefined || valor === '') return null
  const n = Number(valor)
  return Number.isFinite(n) ? n : null
}

// Desglose de puntos por set, mismo criterio que FMVBAdapter.setsDetalleFMVB
// (issue #488 original, reproducido aquí porque RFEVB da el mismo desglose).
function setsDetalleRFEVB(p: PartidoRFEVB, esLocal: boolean): { favor: number; contra: number }[] | null {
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

// Mismo criterio de derivación que FMVBAdapter.estadoPartidoFMVB. A
// diferencia de FMVB (que deja el partido sin pabellón/hora hasta ~2
// semanas antes), RFEVB programa toda la temporada por adelantado
// (comprobado: la última jornada, meses vista, ya tiene pabellón asignado) —
// en la práctica "hora === '0:00'" casi nunca ocurrirá aquí, pero se
// mantiene el mismo criterio defensivo por si una fase todavía no
// confirmada (playoff de final de temporada) se comporta distinto.
function sinProgramarRFEVB(p: PartidoRFEVB): boolean {
  return p.hora === '0:00'
}

function estadoPartidoRFEVB(p: PartidoRFEVB): EstadoPartido {
  if (sinProgramarRFEVB(p)) return 'pendiente_programacion'
  if (p.finalizado) return 'finalizado'
  if (p.esAplazado) return 'aplazado'
  return 'confirmado'
}

// Escudo de un club de RFEVB por su id externo — mismo patrón que
// FMVBAdapter.obtenerEscudoFMVB, usado por el proxy
// `/api/escudos/[proveedor]/[clubIdExterno]` vía
// construirAdaptador.obtenerEscudoDelProveedor().
export async function obtenerEscudoRFEVB(clubIdExterno: string): Promise<{ cuerpo: ArrayBuffer; contentType: string } | null> {
  const url = new URL('escudos/fotoEscudoClub', urlBase())
  url.searchParams.set('Id', clubIdExterno)
  const respuesta = await fetch(url.toString())
  if (!respuesta.ok) return null
  return {
    cuerpo: await respuesta.arrayBuffer(),
    contentType: respuesta.headers.get('content-type') ?? 'image/png',
  }
}

type PabellonClubRFEVB = {
  id: number
  nombre: string
  poblacion: string
  direccion: string
  codigo_postal: string
}

// Pabellones del club en RFEVB (issue #509) — mismo criterio que
// obtenerPabellonesClubFMVB, confirmado contra la API real
// (rfevb.fontventa.com/api/equipos/getPabellonesClub).
export async function obtenerPabellonesClubRFEVB(contexto: ContextoOrganizador): Promise<PabellonExternoDTO[]> {
  const pabellones = await obtenerJSON<PabellonClubRFEVB[]>('equipos/getPabellonesClub', { clubId: idClub(contexto) })
  return pabellones.map((p) => ({
    externalId: String(p.id),
    nombre: p.nombre,
    direccion: p.direccion || null,
    poblacion: p.poblacion || null,
    codigoPostal: p.codigo_postal || null,
  }))
}

export class RFEVBAdapter implements CompetitionProvider {
  // Feature #750: datos del club por temporada; feature #751: los recibe al
  // construirse, igual que FMVBAdapter.
  readonly camposConfiguracion: readonly CampoConfiguracionOrganizador[] = [CAMPO_CLUB_ID, CAMPO_GRUPOS_IDS]
  readonly escudoOrganizador = '/organizadores/rfevb.png'

  constructor(private readonly contexto?: ContextoOrganizador) {}

  // Mismo criterio de caché que FMVBAdapter: getFixtures/getResults
  // comparten el mismo fetch de jornadas+partidos por grupo.
  private readonly cachePartidos = new Map<string, Promise<PartidoConJornada[]>>()

  // Una consulta de pabellones por club local y sincronización.
  private readonly cacheZonas = new Map<string, Promise<string>>()

  private zonaDelClubLocal(clubId: string): Promise<string> {
    let promesa = this.cacheZonas.get(clubId)
    if (!promesa) {
      promesa = obtenerJSON<PabellonClubRFEVB[]>('equipos/getPabellonesClub', { clubId })
        .then((pabellones) =>
          pabellones.some((p) => RE_CODIGO_POSTAL_CANARIAS.test((p.codigo_postal ?? '').trim())) ? ZONA_CANARIAS : ZONA_PENINSULA
        )
        .catch((error) => {
          // Sin pabellones no se cae la sincronización: hora de la península.
          console.error(`RFEVB: no se han podido leer los pabellones del club ${clubId}`, error)
          return ZONA_PENINSULA
        })
      this.cacheZonas.set(clubId, promesa)
    }
    return promesa
  }

  /** Zona de la hora de cada partido, por id. Uno sin programar no tiene hora real: la de la península, sin consultar. */
  private async zonaDeLosPartidos(partidos: PartidoRFEVB[]): Promise<Map<number, string>> {
    const zonas = await Promise.all(
      partidos.map(async (p) => [p.id, sinProgramarRFEVB(p) || !p.clubLocalId ? ZONA_PENINSULA : await this.zonaDelClubLocal(p.clubLocalId)] as const)
    )
    return new Map(zonas)
  }

  private async partidosDelGrupo(grupoId: string): Promise<PartidoConJornada[]> {
    let promesa = this.cachePartidos.get(grupoId)
    if (!promesa) {
      promesa = (async () => {
        const jornadas = await obtenerJSON<JornadaRFEVB[]>('competiciones/getJornadasGrupo', { grupoId })
        const porJornada = await Promise.all(
          jornadas.map(async (jornada) => {
            const partidos = await obtenerJSON<PartidoRFEVB[]>('competiciones/getPartidosByJornada', {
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

  // Alcance: solo los ids de grupo de la temporada (ver CAMPO_GRUPOS_IDS) —
  // no el catálogo completo de la federación, mismo alcance que FMVBAdapter
  // aunque el mecanismo de descubrimiento sea distinto.
  async listCompetitions(_temporadaExterna: string): Promise<CompeticionCatalogoDTO[]> {
    const gruposUnicos = [...new Set(idsGrupos(this.contexto))]
    const temporadaExterna = temporadaRFEVBActual()

    return Promise.all(
      gruposUnicos.map(async (grupoId): Promise<CompeticionCatalogoDTO> => {
        const datos = await obtenerJSON<DatosGrupoRFEVB>('competiciones/getDatosGrupoCompeticion', { grupoId })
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

  // Issue #524: búsqueda directa de un grupo por su id externo, mismo
  // criterio y endpoint que FMVBAdapter.buscarPorId — vía de escape cuando
  // el grupo no está en los ids de grupo de la temporada (lista mantenida a
  // mano) aunque exista y el club participe en él de verdad.
  async buscarPorId(externalId: string): Promise<CompeticionCatalogoDTO | null> {
    const datos = await obtenerJSON<DatosGrupoRFEVB>('competiciones/getDatosGrupoCompeticion', { grupoId: externalId })
    if (!datos.nombre) return null
    return {
      externalId,
      temporadaExterna: temporadaRFEVBActual(),
      categoria: normalizarCategoria(datos.competicion),
      genero: normalizarGenero(datos.competicion),
      division: datos.division || null,
      grupo: datos.nombre || null,
      tipoCompeticion: datos.tipoCompeticion || null,
    }
  }

  // Issue #524: mismo criterio y endpoints que FMVBAdapter (mismo backend).
  async listarTiposCatalogo(): Promise<OpcionCatalogoExterno[]> {
    const tipos = await obtenerJSON<TipoCompeticionRFEVB[]>('competiciones/getTiposCompeticion', {})
    return tipos.map((t) => ({ id: String(t.id), nombre: t.nombre }))
  }

  async listarCompeticionesDeTipo(tipoId: string): Promise<OpcionCatalogoExterno[]> {
    const competiciones = await obtenerJSON<CompeticionRFEVB[]>('competiciones/getCompeticiones', { tipoCompeticionId: tipoId })
    return competiciones.map((c) => ({ id: String(c.id), nombre: c.nombre_comp.trim() }))
  }

  async listarDivisionesDeCompeticion(competicionId: string): Promise<OpcionCatalogoExterno[]> {
    const divisiones = await obtenerJSON<DivisionRFEVB[]>('competiciones/getCompeticionesTemporada', { competicionId })
    return divisiones.map((d) => ({ id: String(d.id), nombre: d.nombre }))
  }

  async listarFasesDeDivision(divisionId: string): Promise<OpcionCatalogoExterno[]> {
    const fases = await obtenerJSON<FaseRFEVB[]>('competiciones/getFasesCompeticion', { competicionTemporadaId: divisionId })
    return fases.map((f) => ({ id: String(f.id), nombre: f.nombre }))
  }

  async listarGruposDeFase(faseId: string): Promise<OpcionCatalogoExterno[]> {
    const grupos = await obtenerJSON<GrupoCompeticionRFEVB[]>('competiciones/getGruposCompeticion', { faseId })
    return grupos.map((g) => ({ id: String(g.id), nombre: g.nombre }))
  }

  async getFixtures(ref: CompetitionRef): Promise<FixtureDTO[]> {
    const miClubId = idClub(this.contexto)
    const partidos = (await this.partidosDelGrupo(ref.externalId)).filter(
      (p) => p.clubLocalId === miClubId || p.clubVisitanteId === miClubId
    )
    const zonas = await this.zonaDeLosPartidos(partidos)
    return partidos
      // Mismo criterio que FMVBAdapter (feature #689): un partido sin
      // programar se carga marcado como fecha por confirmar — ver comentario
      // de estadoPartidoRFEVB sobre por qué en RFEVB casi nunca ocurre.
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
          fechaHoraISO: fechaHoraISORFEVB(p.fecha, p.hora, zonas.get(p.id)!),
          esLocal,
          jornada: p.jornadaNumero,
          lugar,
          clubIdExterno: miClubId,
          rivalClubIdExterno: esLocal ? p.clubVisitanteId : p.clubLocalId,
          fechaPorConfirmar: sinProgramarRFEVB(p),
        }
      })
  }

  async getResults(ref: CompetitionRef): Promise<ResultadoDTO[]> {
    const miClubId = idClub(this.contexto)
    const partidos = await this.partidosDelGrupo(ref.externalId)
    return partidos
      .filter((p) => p.clubLocalId === miClubId || p.clubVisitanteId === miClubId)
      .map((p): ResultadoDTO => {
        const estado = estadoPartidoRFEVB(p)
        if (estado !== 'finalizado') return { externalId: String(p.id), estado }

        const esLocal = p.clubLocalId === miClubId
        const setsLocal = numeroONulo(p.sets_local)
        const setsVisitante = numeroONulo(p.sets_visitante)
        const detalleSets = setsDetalleRFEVB(p, esLocal)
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
    const zonas = await this.zonaDeLosPartidos(partidos)
    return partidos.map((p): PartidoCompeticionDTO => {
      const estado = estadoPartidoRFEVB(p)
      const base: PartidoCompeticionDTO = {
        externalId: String(p.id),
        jornada: p.jornadaNumero,
        fechaHoraISO: fechaHoraISORFEVB(p.fecha, p.hora, zonas.get(p.id)!),
        fechaPorConfirmar: sinProgramarRFEVB(p),
        localNombre: p.equipo_local.trim(),
        localClubIdExterno: p.clubLocalId || null,
        visitanteNombre: p.equipo_visitante.trim(),
        visitanteClubIdExterno: p.clubVisitanteId || null,
        estado,
      }
      if (estado !== 'finalizado') return base
      const detalle = setsDetalleRFEVB(p, true)
      return {
        ...base,
        setsLocal: numeroONulo(p.sets_local),
        setsVisitante: numeroONulo(p.sets_visitante),
        ...(detalle && { detalleSets: detalle.map((s) => ({ local: s.favor, visitante: s.contra })) }),
      }
    })
  }

  async getStandings(ref: CompetitionRef): Promise<ClasificacionDTO[]> {
    const miClubId = idClub(this.contexto)
    const filas = await obtenerJSON<ClasificacionFilaRFEVB[]>('competiciones/getClasificacionGrupo', {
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
        clubIdExterno,
        esEquipoPropio: clubIdExterno === miClubId,
      }
    })
  }
}

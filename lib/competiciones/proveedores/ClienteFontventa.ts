import { categoriaDeClave } from '@/lib/clasificacionEquipos'
import type { EstadoPartido } from '@/lib/estadosPartido'
import { construirFechaHora } from '@/lib/zonaHoraria'
import type {
  CampoConfiguracionOrganizador,
  ClasificacionDTO,
  CompeticionCatalogoDTO,
  CompetitionRef,
  ContextoOrganizador,
  FixtureDTO,
  OpcionCatalogoExterno,
  PabellonExternoDTO,
  PartidoCompeticionDTO,
  ResultadoDTO,
} from './CompetitionProvider'
import { datoClubOrganizador } from './datoClubOrganizador'

// Cliente del backend de Fontventa, que usan las federaciones FMVB
// (intranet.fmvoley.com) y RFEVB (rfevb.fontventa.com): mismos endpoints,
// mismos nombres de campo y mismos formatos de fecha. Cada adaptador de
// federación es una clase independiente que implementa `CompetitionProvider`
// y se apoya en un `ClienteFontventa` por composición (nunca por herencia):
// que dos federaciones compartan proveedor de software hoy no obliga a que se
// comporten igual mañana, y cada adaptador puede sustituir cualquier método
// sin tocar al otro (ver «Adaptadores de federación» en
// docs/ARCHITECTURE.md). Si una federación cambia la forma de su respuesta,
// su adaptador rompe hasta que se actualice.

/** Lo que distingue a una federación del mismo backend: cómo se llama y de dónde sale su URL. */
export type ConfigFederacion = {
  /** Nombre en los mensajes de error y en `datoClubOrganizador` («FMVB»). */
  nombre: string
  /** Variable de entorno con la URL base de la API. */
  urlBaseEnv: string
  /** Campo de configuración con el id del club en la federación. */
  campoClubId: CampoConfiguracionOrganizador
}

type DatosGrupo = {
  nombre: string
  division: string
  competicion: string
  // Nombre del tipo de competición (p. ej. "Federadas", "Copa CAM"): ya viene
  // en esta misma respuesta, no hace falta llamar aparte a getTiposCompeticion.
  tipoCompeticion: string
}

// Formas reducidas de la respuesta de cada nivel de la exploración en cascada
// del catálogo (Tipo→Competición→División→Fase→Grupo).
type TipoCompeticion = { id: string; nombre: string }
type Competicion = { id: string; nombre_comp: string }
type Division = { id: string; nombre: string }
type Fase = { id: string; nombre: string }
type GrupoCompeticion = { id: string; nombre: string }

type Jornada = {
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

type PartidoConJornada = PartidoFederacion & { jornadaNumero: string }

type ClasificacionFila = {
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

type PabellonClub = {
  id: number
  nombre: string
  poblacion: string
  direccion: string
  codigo_postal: string
}

function quitarAcentos(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

// Las federaciones no separan categoría y género en campos fiables: el nombre
// de competición ("INFANTIL FEMENINO", "SUPERLIGA MASCULINA 2"...) es la única
// fuente consistente.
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

// fecha: "DD/MM/YYYY", hora: "H:mm" (sin cero a la izquierda) — formato propio
// del backend, distinto del YYYY-MM-DD/HH:MM que espera construirFechaHora.
function fechaHoraISO(fecha: string, hora: string, zona: string): string {
  const [dia, mes, anio] = fecha.split('/')
  const [h, m] = hora.split(':')
  return construirFechaHora(zona, `${anio}-${mes}-${dia}`, `${h.padStart(2, '0')}:${m.padStart(2, '0')}`)
}

function numeroONulo(valor: string | undefined): number | null {
  if (valor === undefined || valor === '') return null
  const n = Number(valor)
  return Number.isFinite(n) ? n : null
}

// Desglose de puntos por set, normalizado a la perspectiva del equipo propio
// igual que sets_local/sets_visitante. Un set "0"-"0" no es un resultado real
// (un set no puede acabar así) — es como la API representa un set que no se
// llegó a jugar (partido decidido en menos de 5), así que se descarta en vez
// de mostrar un quinto set fantasma.
function setsDetalle(p: PartidoFederacion, esLocal: boolean): { favor: number; contra: number }[] | null {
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
  return p.hora === '0:00'
}

function estadoPartido(p: PartidoFederacion): EstadoPartido {
  if (sinProgramar(p)) return 'pendiente_programacion'
  if (p.finalizado) return 'finalizado'
  if (p.esAplazado) return 'aplazado'
  return 'confirmado'
}

/** Zona horaria de la hora de cada partido, según lo que sepa cada federación. */
export type ZonaDeLosPartidos = (partidos: PartidoFederacion[]) => Promise<(partido: PartidoFederacion) => string>

export class ClienteFontventa {
  // getFixtures/getResults/getCompetitionMatches comparten el mismo fetch de
  // jornadas+partidos por grupo — CompetitionService las llama juntas y esta
  // caché evita duplicar ~22 peticiones por sincronización (una liga
  // federada suele tener 22 jornadas).
  private readonly cachePartidos = new Map<string, Promise<PartidoConJornada[]>>()

  constructor(
    private readonly config: ConfigFederacion,
    private readonly contexto?: ContextoOrganizador
  ) {}

  obtenerJSON<T>(ruta: string, params: Record<string, string | number>): Promise<T> {
    return obtenerJSONFederacion<T>(this.config, ruta, params)
  }

  idClub(): string {
    return idClubFederacion(this.config, this.contexto)
  }

  private async partidosDelGrupo(grupoId: string): Promise<PartidoConJornada[]> {
    let promesa = this.cachePartidos.get(grupoId)
    if (!promesa) {
      promesa = (async () => {
        const jornadas = await this.obtenerJSON<Jornada[]>('competiciones/getJornadasGrupo', { grupoId })
        const porJornada = await Promise.all(
          jornadas.map(async (jornada) => {
            const partidos = await this.obtenerJSON<PartidoFederacion[]>('competiciones/getPartidosByJornada', {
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

  private async datosGrupo(grupoId: string | number): Promise<DatosGrupo> {
    return this.obtenerJSON<DatosGrupo>('competiciones/getDatosGrupoCompeticion', { grupoId })
  }

  private aCompeticionCatalogo(externalId: string, datos: DatosGrupo): CompeticionCatalogoDTO {
    return {
      externalId,
      temporadaExterna: temporadaFederacionActual(),
      categoria: normalizarCategoria(datos.competicion),
      genero: normalizarGenero(datos.competicion),
      division: datos.division || null,
      grupo: datos.nombre || null,
      tipoCompeticion: datos.tipoCompeticion || null,
    }
  }

  // Alcance: solo los grupos que da el adaptador (los del club propio), no el
  // catálogo completo de la federación — es lo único que un admin necesita
  // para enlazar sus propios equipos. Cada federación sabe de dónde salen.
  async listCompetitions(idsGrupos: (string | number)[]): Promise<CompeticionCatalogoDTO[]> {
    const gruposUnicos = [...new Set(idsGrupos)]
    return Promise.all(gruposUnicos.map(async (grupoId) => this.aCompeticionCatalogo(String(grupoId), await this.datosGrupo(grupoId))))
  }

  // Búsqueda directa de un grupo por su id externo, vía de escape cuando
  // `listCompetitions` no lo trae aunque el club sí compita ahí. Un grupoId
  // inexistente responde 200 con `nombre`/`competicion`/etc. a `null` (sin
  // marcar Error.HasError), no un 404 — por eso se detecta por `nombre`
  // ausente, no por el status.
  async buscarPorId(externalId: string): Promise<CompeticionCatalogoDTO | null> {
    const datos = await this.datosGrupo(externalId)
    if (!datos.nombre) return null
    return this.aCompeticionCatalogo(externalId, datos)
  }

  // Exploración en cascada del catálogo completo, mismos endpoints y orden
  // que el selector Tipo→Competición→División→Fase→Grupo de las webs de las
  // federaciones.
  async listarTiposCatalogo(): Promise<OpcionCatalogoExterno[]> {
    const tipos = await this.obtenerJSON<TipoCompeticion[]>('competiciones/getTiposCompeticion', {})
    return tipos.map((t) => ({ id: String(t.id), nombre: t.nombre }))
  }

  async listarCompeticionesDeTipo(tipoId: string): Promise<OpcionCatalogoExterno[]> {
    const competiciones = await this.obtenerJSON<Competicion[]>('competiciones/getCompeticiones', { tipoCompeticionId: tipoId })
    return competiciones.map((c) => ({ id: String(c.id), nombre: c.nombre_comp.trim() }))
  }

  // El nombre del endpoint ("competiciones por temporada") es el de la propia
  // API, pero lo que devuelve es el nivel de «división» (p. ej. para
  // «SENIOR MASCULINO»: «1ª DIVISIÓN AUT. PREFERENTE», «2ª DIVISIÓN AUT.
  // PREFERENTE»...) — su `id` es el que pide después `listarFasesDeDivision`
  // como `competicionTemporadaId`.
  async listarDivisionesDeCompeticion(competicionId: string): Promise<OpcionCatalogoExterno[]> {
    const divisiones = await this.obtenerJSON<Division[]>('competiciones/getCompeticionesTemporada', { competicionId })
    return divisiones.map((d) => ({ id: String(d.id), nombre: d.nombre }))
  }

  async listarFasesDeDivision(divisionId: string): Promise<OpcionCatalogoExterno[]> {
    const fases = await this.obtenerJSON<Fase[]>('competiciones/getFasesCompeticion', { competicionTemporadaId: divisionId })
    return fases.map((f) => ({ id: String(f.id), nombre: f.nombre }))
  }

  // Último nivel: el `id` de cada grupo es el `grupoId`/`external_id` real que
  // resuelve después `buscarPorId()`.
  async listarGruposDeFase(faseId: string): Promise<OpcionCatalogoExterno[]> {
    const grupos = await this.obtenerJSON<GrupoCompeticion[]>('competiciones/getGruposCompeticion', { faseId })
    return grupos.map((g) => ({ id: String(g.id), nombre: g.nombre }))
  }

  async getFixtures(ref: CompetitionRef, zonasDeLosPartidos: ZonaDeLosPartidos): Promise<FixtureDTO[]> {
    const miClubId = this.idClub()
    const partidos = (await this.partidosDelGrupo(ref.externalId)).filter(
      (p) => p.clubLocalId === miClubId || p.clubVisitanteId === miClubId
    )
    const zonaDe = await zonasDeLosPartidos(partidos)
    // La federación crea el partido en el calendario sin hora ni pabellón
    // hasta ~2 semanas antes del encuentro, con la fecha de referencia de la
    // jornada y hora "0:00": se carga marcado como fecha por confirmar y una
    // sincronización posterior le pone fecha real.
    return partidos.map((p): FixtureDTO => {
      const esLocal = p.clubLocalId === miClubId
      // El pabellón del feed se guarda también de local — un partido
      // sincronizado no tiene cancha propia (`eventos.cancha_id` nulo) y sin
      // esto se quedaba sin lugar en todas las ventanas. Sin pabellón todavía
      // (partido sin programar), `null`.
      const lugar = [p.pabellon, p.direccion].filter(Boolean).join(', ') || null
      return {
        externalId: String(p.id),
        rival: (esLocal ? p.equipo_visitante : p.equipo_local).trim(),
        fechaHoraISO: fechaHoraISO(p.fecha, p.hora, zonaDe(p)),
        esLocal,
        jornada: p.jornadaNumero,
        lugar,
        clubIdExterno: miClubId,
        rivalClubIdExterno: esLocal ? p.clubVisitanteId : p.clubLocalId,
        fechaPorConfirmar: sinProgramar(p),
      }
    })
  }

  async getResults(ref: CompetitionRef): Promise<ResultadoDTO[]> {
    const miClubId = this.idClub()
    const partidos = await this.partidosDelGrupo(ref.externalId)
    return partidos
      .filter((p) => p.clubLocalId === miClubId || p.clubVisitanteId === miClubId)
      .map((p): ResultadoDTO => {
        const estado = estadoPartido(p)
        if (estado !== 'finalizado') return { externalId: String(p.id), estado }

        const esLocal = p.clubLocalId === miClubId
        const setsLocal = numeroONulo(p.sets_local)
        const setsVisitante = numeroONulo(p.sets_visitante)
        const detalleSets = setsDetalle(p, esLocal)
        return {
          externalId: String(p.id),
          estado,
          setsFavor: esLocal ? setsLocal : setsVisitante,
          setsContra: esLocal ? setsVisitante : setsLocal,
          ...(detalleSets && { detalleSets }),
        }
      })
  }

  // Todos los partidos del grupo, con local y visitante tal cual.
  async getCompetitionMatches(ref: CompetitionRef, zonasDeLosPartidos: ZonaDeLosPartidos): Promise<PartidoCompeticionDTO[]> {
    const partidos = await this.partidosDelGrupo(ref.externalId)
    const zonaDe = await zonasDeLosPartidos(partidos)
    return partidos.map((p): PartidoCompeticionDTO => {
      const estado = estadoPartido(p)
      const base: PartidoCompeticionDTO = {
        externalId: String(p.id),
        jornada: p.jornadaNumero,
        fechaHoraISO: fechaHoraISO(p.fecha, p.hora, zonaDe(p)),
        fechaPorConfirmar: sinProgramar(p),
        localNombre: p.equipo_local.trim(),
        localClubIdExterno: p.clubLocalId || null,
        visitanteNombre: p.equipo_visitante.trim(),
        visitanteClubIdExterno: p.clubVisitanteId || null,
        estado,
      }
      if (estado !== 'finalizado') return base
      const detalle = setsDetalle(p, true)
      return {
        ...base,
        setsLocal: numeroONulo(p.sets_local),
        setsVisitante: numeroONulo(p.sets_visitante),
        ...(detalle && { detalleSets: detalle.map((s) => ({ local: s.favor, visitante: s.contra })) }),
      }
    })
  }

  async getStandings(ref: CompetitionRef): Promise<ClasificacionDTO[]> {
    const miClubId = this.idClub()
    const filas = await this.obtenerJSON<ClasificacionFila[]>('competiciones/getClasificacionGrupo', {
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
        // Id de club por fila, para el escudo y para identificar el equipo
        // propio comparando ids (como esLocal en getFixtures) en vez de por
        // nombre.
        clubIdExterno,
        esEquipoPropio: clubIdExterno === miClubId,
      }
    })
  }
}

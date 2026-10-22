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
import { ClienteFontventa } from './ClienteFontventa'
import {
  obtenerEscudoFederacion,
  obtenerPabellonesClubFederacion,
  temporadaFederacionActual,
  urlBaseFederacion,
  type ConfigFederacion,
  type PartidoFederacion,
} from './fontventaApoyo'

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
// 2026-09-22. Lo que comparte con RFEVB vive en `BaseAdapterFederacion`.
//
// La API no requiere autenticación (confirmado por el usuario en el plan de
// la #360): solo hace falta la URL base, por variable de entorno, y el id de
// club en el sistema de FMVB — nunca hardcodeado, porque cada club que use la
// app tendrá un id de FMVB distinto (mismo criterio que la techdebt
// #240/#241). Desde la feature #751 ese id es un dato del organizador en cada
// temporada (`temporada_organizadores`), que el adaptador recibe al
// construirse.
const CAMPO_CLUB_ID: CampoConfiguracionOrganizador = {
  clave: 'clubId',
  etiqueta: 'Id del club en FMVB',
  tipo: 'entero',
  obligatorio: true,
  ayuda: 'Número que identifica al club en la intranet de la federación.',
}

const CONFIG_FMVB: ConfigFederacion = { nombre: 'FMVB', urlBaseEnv: 'FMVB_API_BASE_URL', campoClubId: CAMPO_CLUB_ID }

type EquipoClubFMVB = {
  grupoId: number
}

type DatosPartidoFMVB = { imagenActa?: string | null }

export const temporadaFMVBActual = temporadaFederacionActual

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

export function obtenerEscudoFMVB(clubIdExterno: string): Promise<{ cuerpo: ArrayBuffer; contentType: string } | null> {
  return obtenerEscudoFederacion(CONFIG_FMVB, clubIdExterno)
}

export function obtenerPabellonesClubFMVB(contexto: ContextoOrganizador): Promise<PabellonExternoDTO[]> {
  return obtenerPabellonesClubFederacion(CONFIG_FMVB, contexto)
}

const zonaFMVB = async (_partidos: PartidoFederacion[]) => () => ZONA_FMVB

export class FMVBAdapter implements CompetitionProvider {
  // Feature #750: datos del club por temporada; feature #751: los recibe al
  // construirse. Sin contexto (exploración del catálogo, campos de la
  // pantalla de Temporadas) solo fallan los métodos que piden el id del club.
  readonly camposConfiguracion: readonly CampoConfiguracionOrganizador[] = [CAMPO_CLUB_ID]
  readonly escudoOrganizador = '/organizadores/fmvb.png'

  private readonly api: ClienteFontventa

  constructor(contexto?: ContextoOrganizador) {
    this.api = new ClienteFontventa(CONFIG_FMVB, contexto)
  }

  // Los grupos en los que compite algún equipo del club propio, vía
  // getEquiposByClubDeVoley.
  async listCompetitions(_temporadaExterna: string): Promise<CompeticionCatalogoDTO[]> {
    const equipos = await this.api.obtenerJSON<EquipoClubFMVB[]>('equipos/getEquiposByClubDeVoley', { clubId: this.api.idClub() })
    return this.api.listCompetitions(equipos.map((e) => e.grupoId))
  }

  buscarPorId(externalId: string): Promise<CompeticionCatalogoDTO | null> {
    return this.api.buscarPorId(externalId)
  }

  listarTiposCatalogo(): Promise<OpcionCatalogoExterno[]> {
    return this.api.listarTiposCatalogo()
  }

  listarCompeticionesDeTipo(tipoId: string): Promise<OpcionCatalogoExterno[]> {
    return this.api.listarCompeticionesDeTipo(tipoId)
  }

  listarDivisionesDeCompeticion(competicionId: string): Promise<OpcionCatalogoExterno[]> {
    return this.api.listarDivisionesDeCompeticion(competicionId)
  }

  listarFasesDeDivision(divisionId: string): Promise<OpcionCatalogoExterno[]> {
    return this.api.listarFasesDeDivision(divisionId)
  }

  listarGruposDeFase(faseId: string): Promise<OpcionCatalogoExterno[]> {
    return this.api.listarGruposDeFase(faseId)
  }

  getFixtures(ref: CompetitionRef): Promise<FixtureDTO[]> {
    return this.api.getFixtures(ref, zonaFMVB)
  }

  getResults(ref: CompetitionRef): Promise<ResultadoDTO[]> {
    return this.api.getResults(ref)
  }

  getCompetitionMatches(ref: CompetitionRef): Promise<PartidoCompeticionDTO[]> {
    return this.api.getCompetitionMatches(ref, zonaFMVB)
  }

  getStandings(ref: CompetitionRef): Promise<ClasificacionDTO[]> {
    return this.api.getStandings(ref)
  }

  async obtenerActa(externalId: string): Promise<string | null> {
    const datos = await this.api.obtenerJSON<DatosPartidoFMVB>('competiciones/getPartido', { partidoId: externalId })
    return enlaceActaFMVB(datos?.imagenActa, urlBaseFederacion(CONFIG_FMVB))
  }
}

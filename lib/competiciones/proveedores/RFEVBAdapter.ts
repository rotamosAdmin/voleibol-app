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
  horaEnCanarias,
  obtenerEscudoFederacion,
  obtenerPabellonesClubFederacion,
  obtenerPabellonesDeClub,
  sinProgramar,
  temporadaFederacionActual,
  type ConfigFederacion,
  type PartidoFederacion,
} from './fontventaApoyo'
import { datoClubOrganizador } from './datoClubOrganizador'
import { datosSeguros } from '@/lib/actions/erroresBD'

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
// intranet.fmvoley.com): lo que comparten vive en `BaseAdapterFederacion`.
//
// La API no requiere autenticación, igual que FMVB: solo hace falta la URL
// base, por variable de entorno, y el id de club en el sistema de RFEVB —
// nunca hardcodeado, mismo criterio que FMVBAdapter. Desde la feature #751
// es un dato del organizador en cada temporada (`temporada_organizadores`),
// que el adaptador recibe al construirse.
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

const CONFIG_RFEVB: ConfigFederacion = { nombre: 'RFEVB', urlBaseEnv: 'RFEVB_API_BASE_URL', campoClubId: CAMPO_CLUB_ID }

export const temporadaRFEVBActual = temporadaFederacionActual

export function obtenerEscudoRFEVB(clubIdExterno: string): Promise<{ cuerpo: ArrayBuffer; contentType: string } | null> {
  return obtenerEscudoFederacion(CONFIG_RFEVB, clubIdExterno)
}

export function obtenerPabellonesClubRFEVB(contexto: ContextoOrganizador): Promise<PabellonExternoDTO[]> {
  return obtenerPabellonesClubFederacion(CONFIG_RFEVB, contexto)
}

export class RFEVBAdapter implements CompetitionProvider {
  // Feature #750: datos del club por temporada; feature #751: los recibe al
  // construirse, igual que FMVBAdapter.
  readonly camposConfiguracion: readonly CampoConfiguracionOrganizador[] = [CAMPO_CLUB_ID, CAMPO_GRUPOS_IDS]
  readonly escudoOrganizador = '/organizadores/rfevb.png'

  // Una consulta de pabellones por club local y sincronización.
  private readonly cacheZonas = new Map<string, Promise<string>>()

  private readonly api: ClienteFontventa

  constructor(private readonly contexto?: ContextoOrganizador) {
    this.api = new ClienteFontventa(CONFIG_RFEVB, contexto)
  }

  private zonaDelClubLocal(clubId: string): Promise<string> {
    let promesa = this.cacheZonas.get(clubId)
    if (!promesa) {
      promesa = obtenerPabellonesDeClub(CONFIG_RFEVB, clubId)
        .then((pabellones) =>
          pabellones.some((p) => RE_CODIGO_POSTAL_CANARIAS.test((p.codigo_postal ?? '').trim())) ? ZONA_CANARIAS : ZONA_PENINSULA
        )
        .catch((error) => {
          // Sin pabellones no se cae la sincronización: hora de la península.
          console.error(`RFEVB: no se han podido leer los pabellones del club ${clubId}`, datosSeguros(error))
          return ZONA_PENINSULA
        })
      this.cacheZonas.set(clubId, promesa)
    }
    return promesa
  }

  private async zonaDelPartido(p: PartidoFederacion): Promise<string> {
    if (sinProgramar(p) || !p.clubLocalId) return ZONA_PENINSULA
    // Un partido que la propia API marca como de hora canaria no necesita consultar pabellones.
    if (horaEnCanarias(p)) return ZONA_CANARIAS
    return this.zonaDelClubLocal(p.clubLocalId)
  }

  /** Zona de la hora de cada partido, por id. Uno sin programar no tiene hora real: la de la península, sin consultar. */
  private readonly zonasDeLosPartidos = async (partidos: PartidoFederacion[]): Promise<(partido: PartidoFederacion) => string> => {
    const zonas = new Map(await Promise.all(partidos.map(async (p) => [p.id, await this.zonaDelPartido(p)] as const)))
    return (p) => zonas.get(p.id)!
  }

  // Los ids de grupo de la temporada (ver CAMPO_GRUPOS_IDS).
  async listCompetitions(_temporadaExterna: string): Promise<CompeticionCatalogoDTO[]> {
    return this.api.listCompetitions(datoClubOrganizador(this.contexto, CAMPO_GRUPOS_IDS, CONFIG_RFEVB.nombre) as string[])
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
    return this.api.getFixtures(ref, this.zonasDeLosPartidos)
  }

  getResults(ref: CompetitionRef): Promise<ResultadoDTO[]> {
    return this.api.getResults(ref)
  }

  getCompetitionMatches(ref: CompetitionRef): Promise<PartidoCompeticionDTO[]> {
    return this.api.getCompetitionMatches(ref, this.zonasDeLosPartidos)
  }

  getStandings(ref: CompetitionRef): Promise<ClasificacionDTO[]> {
    return this.api.getStandings(ref)
  }
}

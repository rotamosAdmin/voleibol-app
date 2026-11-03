import type {
  CampoConfiguracionOrganizador,
  ClasificacionDTO,
  CompeticionCatalogoDTO,
  CompetitionProvider,
  CompetitionRef,
  FixtureDTO,
  PartidoCompeticionDTO,
  ResultadoDTO,
} from './CompetitionProvider'
import { ClienteClupik, grupoClupikDe } from './ClienteClupik'
import type { FilaClasificacionClupik, PartidoClupik } from './paginasClupik'
import { normalizarNombreEquipo } from '../filaRivalClasificacion'
import { ErrorDeNegocio } from '@/lib/actions/erroresBD'
import type { EstadoPartido } from '@/lib/estadosPartido'

// Adaptador de los organizadores que publican en Clupik (feature #1062,
// análisis #564), el primero ADS Sierra. Lee la web con `ClienteClupik`.
//
// - Un grupo de Clupik es una competición de la app; `external_id` es
//   `<torneo>-<grupo>`.
// - Clupik no asocia equipos a un club: el equipo propio es el id de equipo
//   (`/team/<id>`) guardado en la competición (`equipo_externo`). El
//   calendario solo trae nombres; la clasificación del grupo, que se lee en
//   la misma sincronización, da el nombre de ese equipo en ese momento.
// - `clubIdExterno` es la clave de la imagen del escudo, la misma para todos
//   los equipos de un club.
// - Sin actas ni catálogo de pabellones. Los partidos son al mejor de 3 sets
//   (`competiciones.sets_por_partido = 3`).

const CAMPOS: readonly CampoConfiguracionOrganizador[] = [
  { clave: 'organizadorId', etiqueta: 'Id del organizador en Clupik', tipo: 'entero', obligatorio: true, ayuda: 'El número de clupik.pro/es/manager/<id>.' },
  { clave: 'temporadaId', etiqueta: 'Id de la temporada en Clupik', tipo: 'entero', obligatorio: true, ayuda: 'El valor de «season» en el listado de competiciones del organizador.' },
  { clave: 'deporteId', etiqueta: 'Id del deporte en Clupik', tipo: 'entero', obligatorio: false, ayuda: '11 = voleibol (si se deja vacío, 11).' },
]

type DatosGrupo = { partidos: PartidoClupik[]; clasificacion: FilaClasificacionClupik[]; propio: FilaClasificacionClupik }

/** Partido sin hora todavía: la fecha de su jornada (a mediodía UTC, el mismo día en cualquier zona de España). */
function fechaDe(p: PartidoClupik): { fechaHoraISO: string; fechaPorConfirmar: boolean } {
  if (p.fechaHoraISO) return { fechaHoraISO: p.fechaHoraISO, fechaPorConfirmar: false }
  if (!p.fechaJornada) throw new ErrorDeNegocio(`El partido ${p.externalId} de Clupik no tiene fecha ni jornada.`)
  return { fechaHoraISO: `${p.fechaJornada}T12:00:00.000Z`, fechaPorConfirmar: true }
}

function estadoDe(p: PartidoClupik): EstadoPartido {
  if (p.sets) return 'finalizado'
  return p.fechaHoraISO ? 'confirmado' : 'pendiente_programacion'
}

export class ClupikAdapter implements CompetitionProvider {
  readonly camposConfiguracion = CAMPOS

  private readonly cliente = new ClienteClupik()
  private readonly grupos = new Map<string, Promise<DatosGrupo>>()

  // El catálogo de Clupik se explora por niveles (competición → grupo →
  // equipo, #1063): no hay un listado de grupos del club que descargar.
  async listCompetitions(_temporadaExterna: string): Promise<CompeticionCatalogoDTO[]> {
    throw new ErrorDeNegocio('Clupik no tiene un catálogo de competiciones del club que descargar.')
  }

  private datosGrupo(ref: CompetitionRef): Promise<DatosGrupo> {
    let promesa = this.grupos.get(ref.externalId)
    if (!promesa) {
      promesa = (async () => {
        const grupo = grupoClupikDe(ref.externalId)
        if (!ref.equipoExterno) throw new ErrorDeNegocio('Falta el equipo del club en Clupik: vuelve a enlazar la competición eligiendo el equipo.')
        const [partidos, clasificacion] = await Promise.all([this.cliente.calendario(grupo), this.cliente.clasificacion(grupo)])
        const propio = clasificacion.find((f) => f.equipoId === ref.equipoExterno)
        if (!propio) {
          throw new ErrorDeNegocio(
            `El equipo ${ref.equipoExterno} no está en la clasificación de este grupo de Clupik: comprueba que la competición está enlazada al grupo y al equipo correctos.`
          )
        }
        return { partidos, clasificacion, propio }
      })()
      this.grupos.set(ref.externalId, promesa)
    }
    return promesa
  }

  private async nuestrosPartidos(ref: CompetitionRef): Promise<{ partido: PartidoClupik; esLocal: boolean; escudoPropio: string | null }[]> {
    const { partidos, propio } = await this.datosGrupo(ref)
    const nombre = normalizarNombreEquipo(propio.nombre)
    return partidos.flatMap((partido) => {
      const esLocal = normalizarNombreEquipo(partido.local.nombre) === nombre
      if (!esLocal && normalizarNombreEquipo(partido.visitante.nombre) !== nombre) return []
      return [{ partido, esLocal, escudoPropio: propio.escudo }]
    })
  }

  async getFixtures(ref: CompetitionRef): Promise<FixtureDTO[]> {
    return (await this.nuestrosPartidos(ref)).map(({ partido: p, esLocal, escudoPropio }) => {
      const rival = esLocal ? p.visitante : p.local
      return {
        externalId: p.externalId,
        rival: rival.nombre,
        ...fechaDe(p),
        esLocal,
        jornada: p.jornada,
        lugar: p.lugar,
        clubIdExterno: escudoPropio,
        rivalClubIdExterno: rival.escudo,
      }
    })
  }

  async getResults(ref: CompetitionRef): Promise<ResultadoDTO[]> {
    return (await this.nuestrosPartidos(ref)).map(({ partido: p, esLocal }): ResultadoDTO => {
      const estado = estadoDe(p)
      if (!p.sets) return { externalId: p.externalId, estado }
      return {
        externalId: p.externalId,
        estado,
        setsFavor: esLocal ? p.sets.local : p.sets.visitante,
        setsContra: esLocal ? p.sets.visitante : p.sets.local,
        ...(p.detalleSets.length > 0 && {
          detalleSets: p.detalleSets.map((s) => (esLocal ? { favor: s.local, contra: s.visitante } : { favor: s.visitante, contra: s.local })),
        }),
      }
    })
  }

  async getCompetitionMatches(ref: CompetitionRef): Promise<PartidoCompeticionDTO[]> {
    const { partidos } = await this.datosGrupo(ref)
    return partidos.map((p): PartidoCompeticionDTO => {
      const base: PartidoCompeticionDTO = {
        externalId: p.externalId,
        jornada: p.jornada,
        ...fechaDe(p),
        localNombre: p.local.nombre,
        localClubIdExterno: p.local.escudo,
        visitanteNombre: p.visitante.nombre,
        visitanteClubIdExterno: p.visitante.escudo,
        estado: estadoDe(p),
      }
      if (!p.sets) return base
      return {
        ...base,
        setsLocal: p.sets.local,
        setsVisitante: p.sets.visitante,
        ...(p.detalleSets.length > 0 && { detalleSets: p.detalleSets }),
      }
    })
  }

  // Los puntos se leen tal cual (ADS Sierra da 3 por 2-0, 2 por 2-1, 1 por
  // 1-2 y 0 por 0-2). El desglose 3-0/3-1/3-2 es de partidos a 5 sets y
  // Clupik no da los puntos en contra: quedan sin dato.
  async getStandings(ref: CompetitionRef): Promise<ClasificacionDTO[]> {
    const { clasificacion, propio } = await this.datosGrupo(ref)
    return clasificacion.map((f) => ({
      equipoNombre: f.nombre,
      posicion: f.posicion,
      puntos: f.puntos,
      partidosJugados: f.jugados,
      partidosGanados: f.ganados,
      partidosPerdidos: f.perdidos,
      setsFavor: f.setsFavor,
      setsContra: f.setsContra,
      puntosFavor: f.puntosFavor,
      clubIdExterno: f.escudo,
      esEquipoPropio: f.equipoId === propio.equipoId,
    }))
  }
}

import type {
  ClasificacionDTO,
  CompeticionCatalogoDTO,
  CompetitionProvider,
  CompetitionRef,
  ContextoOrganizador,
  FixtureDTO,
  OpcionCatalogoExterno,
  PartidoCompeticionDTO,
  ResultadoDTO,
} from './CompetitionProvider'
import { carpetaDeGrupo, carpetaDeTemporada, ClienteClupik } from './ClienteClupik'
import type { FilaClasificacionClupik, PartidoClupik } from './paginasClupik'
import { normalizarNombreEquipo } from '../filaRivalClasificacion'
import { ErrorDeNegocio } from '@/lib/actions/erroresBD'
import type { EstadoPartido } from '@/lib/estadosPartido'

// Adaptador de los organizadores que publican en Clupik (feature #1062,
// análisis #564), el primero ADS Sierra. Lee con `ClienteClupik` las páginas
// que el admin guarda desde su navegador y sube a Storage (feature #1063):
// Clupik no deja leer su web a la app.
//
// - Se enlaza como una federación: «Actualizar catálogo» trae una competición
//   por carpeta (`external_id`: `<categoría>/<fase>/<grupo>`, `<categoría>/<fase>`
//   si la fase no tiene grupos o `<categoría>` si es una sola competición) de
//   las categorías de ADS Sierra (`CATEGORIAS_CLUPIK`), y crea las carpetas de
//   las categorías si faltan.
// - Clupik no asocia equipos a un club: el equipo propio es el id de equipo
//   (`/team/<id>`) que el admin elige al enlazar, de la clasificación subida
//   (`listarEquiposExternos`), y se guarda en `equipo_externo`. El calendario
//   solo trae nombres; la clasificación da el nombre de ese equipo.
// - Sin escudos, actas ni catálogo de pabellones. Los partidos son al mejor
//   de 3 sets (`competiciones.sets_por_partido = 3`).

/** Una competición de ADS Sierra en Clupik y su carpeta en Storage. */
type CategoriaClupik = { carpeta: string; nombre: string; categoria: string; genero: string }

/**
 * Las competiciones que ADS Sierra publica en Clupik. `categoria` y `genero`
 * son los valores del catálogo de la app (`CATEGORIAS`/`GENEROS` de
 * lib/clasificacionEquipos.ts); la absoluta es `senior`.
 */
export const CATEGORIAS_CLUPIK: readonly CategoriaClupik[] = [
  { carpeta: 'absoluto-femenino', nombre: 'VOLEIBOL ABSOLUTO FEMENINO', categoria: 'senior', genero: 'femenino' },
  { carpeta: 'absoluto-masculino', nombre: 'VOLEIBOL ABSOLUTO MASCULINO', categoria: 'senior', genero: 'masculino' },
  { carpeta: 'alevin-femenino', nombre: 'VOLEIBOL ALEVÍN FEMENINO', categoria: 'alevin', genero: 'femenino' },
  { carpeta: 'alevin-mixto', nombre: 'VOLEIBOL ALEVÍN MIXTO', categoria: 'alevin', genero: 'mixto' },
  { carpeta: 'benjamin-mixto', nombre: 'VOLEIBOL BENJAMÍN MIXTO', categoria: 'benjamin', genero: 'mixto' },
  { carpeta: 'cadete-femenino', nombre: 'VOLEIBOL CADETE FEMENINO', categoria: 'cadete', genero: 'femenino' },
  { carpeta: 'cadete-mixto', nombre: 'VOLEIBOL CADETE MIXTO', categoria: 'cadete', genero: 'mixto' },
  { carpeta: 'infantil-femenino', nombre: 'VOLEIBOL INFANTIL FEMENINO', categoria: 'infantil', genero: 'femenino' },
  { carpeta: 'infantil-mixto', nombre: 'VOLEIBOL INFANTIL MIXTO', categoria: 'infantil', genero: 'mixto' },
  { carpeta: 'juvenil-femenino', nombre: 'VOLEIBOL JUVENIL FEMENINO', categoria: 'juvenil', genero: 'femenino' },
]

const capitalizar = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1)
const conEspacios = (carpeta: string) => carpeta.replace(/[-_]+/g, ' ')

/** «1fase» → «1ª Fase»; otro nombre, tal cual con mayúscula inicial. */
export function nombreDeFase(carpeta: string): string {
  const m = /^(\d{1,2})-?fase$/.exec(carpeta)
  return m ? `${m[1]}ª Fase` : capitalizar(conEspacios(carpeta))
}

/** «grupo1» → «Grupo 1», «grupooro» → «Grupo Oro». */
export function nombreDeGrupo(carpeta: string): string {
  const m = /^grupo[-_]?(.+)$/.exec(carpeta)
  return m ? `Grupo ${capitalizar(conEspacios(m[1]))}` : capitalizar(conEspacios(carpeta))
}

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
  private readonly grupos = new Map<string, Promise<DatosGrupo>>()

  constructor(
    private readonly contexto?: ContextoOrganizador,
    private readonly cliente = new ClienteClupik()
  ) {}

  /**
   * Una competición por carpeta de la temporada en la que se enlaza (la del
   * contexto; `_temporadaExterna` no se usa): `<categoría>/<fase>/<grupo>`, o
   * sin grupo y sin fase cuando no los hay (la categoría es una sola
   * competición). Antes crea las carpetas de las categorías que falten, para
   * que el admin solo tenga que añadir las de fases y grupos, si los hay.
   */
  async listCompetitions(_temporadaExterna: string): Promise<CompeticionCatalogoDTO[]> {
    if (!this.contexto) throw new ErrorDeNegocio('Falta la temporada de la que leer las carpetas de Clupik.')
    const { temporada, proveedorNombre, configuracion } = this.contexto
    if (!configuracion) {
      throw new ErrorDeNegocio(
        `${proveedorNombre} no está habilitado como organizador de la temporada ${temporada.nombre}: habilítalo en Temporadas › Organizadores.`
      )
    }
    const carpetaTemporada = carpetaDeTemporada(temporada.nombre)
    await this.cliente.asegurarCarpetas(
      carpetaTemporada,
      CATEGORIAS_CLUPIK.map((c) => c.carpeta)
    )
    const porCategoria = await Promise.all(
      CATEGORIAS_CLUPIK.map(async (c) =>
        (await this.cliente.competicionesDeCategoria(carpetaTemporada, c.carpeta)).map(
          ({ fase, grupo }): CompeticionCatalogoDTO => ({
            externalId: [c.carpeta, fase, grupo].filter(Boolean).join('/'),
            temporadaExterna: carpetaTemporada,
            categoria: c.categoria,
            genero: c.genero,
            division: fase ? nombreDeFase(fase) : null,
            grupo: grupo ? nombreDeGrupo(grupo) : null,
          })
        )
      )
    )
    return porCategoria.flat()
  }

  /** Los equipos de la clasificación subida del grupo, para elegir el propio al enlazar. */
  async listarEquiposExternos(ref: CompetitionRef): Promise<OpcionCatalogoExterno[]> {
    const clasificacion = await this.cliente.clasificacionDeGrupo(carpetaDeGrupo(ref.temporadaExterna, ref.externalId))
    return clasificacion.map((f) => ({ id: f.equipoId, nombre: f.nombre }))
  }

  private datosGrupo(ref: CompetitionRef): Promise<DatosGrupo> {
    let promesa = this.grupos.get(ref.externalId)
    if (!promesa) {
      promesa = (async () => {
        const carpeta = carpetaDeGrupo(ref.temporadaExterna, ref.externalId)
        if (!ref.equipoExterno) throw new ErrorDeNegocio('Falta el equipo del club en Clupik: vuelve a enlazar la competición eligiendo el equipo.')
        const { partidos, clasificacion } = await this.cliente.paginasDeGrupo(carpeta)
        const propio = clasificacion.find((f) => f.equipoId === ref.equipoExterno)
        if (!propio) {
          throw new ErrorDeNegocio(
            `El equipo ${ref.equipoExterno} no está en la clasificación de la carpeta «${carpeta}» de Clupik: comprueba que las páginas son de ese grupo y que la competición está enlazada al equipo correcto.`
          )
        }
        return { partidos, clasificacion, propio }
      })()
      this.grupos.set(ref.externalId, promesa)
    }
    return promesa
  }

  private async nuestrosPartidos(ref: CompetitionRef): Promise<{ partido: PartidoClupik; esLocal: boolean }[]> {
    const { partidos, propio } = await this.datosGrupo(ref)
    const nombre = normalizarNombreEquipo(propio.nombre)
    return partidos.flatMap((partido) => {
      const esLocal = normalizarNombreEquipo(partido.local.nombre) === nombre
      if (!esLocal && normalizarNombreEquipo(partido.visitante.nombre) !== nombre) return []
      return [{ partido, esLocal }]
    })
  }

  async getFixtures(ref: CompetitionRef): Promise<FixtureDTO[]> {
    return (await this.nuestrosPartidos(ref)).map(({ partido: p, esLocal }) => ({
      externalId: p.externalId,
      rival: (esLocal ? p.visitante : p.local).nombre,
      ...fechaDe(p),
      esLocal,
      jornada: p.jornada,
      lugar: p.lugar,
      clubIdExterno: null,
      rivalClubIdExterno: null,
    }))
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
        localClubIdExterno: null,
        visitanteNombre: p.visitante.nombre,
        visitanteClubIdExterno: null,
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
      clubIdExterno: null,
      esEquipoPropio: f.equipoId === propio.equipoId,
    }))
  }
}

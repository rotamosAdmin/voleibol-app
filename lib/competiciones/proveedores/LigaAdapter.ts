import type { PoolClient } from 'pg'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { obtenerClasificacionEdicion } from '@/lib/ligas/clasificacionDb'
import { obtenerActaPartido } from '@/lib/ligas/actaPartidoLigaDb'
import type { ActaLigaClub } from '@/lib/partidos/actaLiga'
import type {
  CampoConfiguracionOrganizador,
  ClasificacionDTO,
  CompeticionCatalogoDTO,
  CompetitionProvider,
  CompetitionRef,
  ContextoOrganizador,
  FixtureDTO,
  PartidoCompeticionDTO,
  ResultadoDTO,
} from './CompetitionProvider'
import { datoClubOrganizador } from './datoClubOrganizador'

// Adaptador de una liga organizada por el club (feature #833, analysis #826):
// la liga es un organizador más, como FMVB o RFEVB. A diferencia de ellos no
// llama a una API externa: lee las tablas de la liga (`liga_*`), con la misma
// forma que tendrá la API pública de la #834 (a la que se cambiará sin tocar
// CompetitionService). Los partidos los crea y los resultados los anota el
// organizador en la liga; el club solo los sincroniza.
//
// Identidad: cada club tiene un id dentro de la liga (`liga_clubes.id`, el
// «Id del club en la liga» que se configura por temporada) y cada equipo suyo
// es un participante (`liga_participantes.id`). El catálogo ofrece los
// participantes de ese club en la temporada; una competición enlazada guarda
// el participante como `external_id`. Los partidos se identifican por el id de
// `liga_partidos`, así que sincronizar nunca duplica. Como `clubIdExterno`
// va el id del participante (no el del club): un club puede inscribir varios
// equipos en la misma liga y hay que distinguirlos en la clasificación.

const CAMPO_CLUB_ID: CampoConfiguracionOrganizador = {
  clave: 'ligaClubId',
  etiqueta: 'Id del club en la liga',
  tipo: 'entero',
  obligatorio: true,
  ayuda: 'Número que identifica al club dentro de la liga. Lo ves en la pestaña Participantes de la edición.',
}

const ERROR_PARTICIPANTE = 'Ese equipo ya no participa en la liga.'

type FilaPartido = {
  id: string
  fecha_hora: Date | string
  local_id: string
  visitante_id: string
  ausente_id: string | null
  estado: string
  sets_local: number | null
  sets_visitante: number | null
  jornada: number
  pabellon: string | null
  direccion: string | null
  local_nombre: string
  visitante_nombre: string
  [set: `set${number}_${'local' | 'visitante'}`]: number | null
}

function idClub(contexto: ContextoOrganizador | undefined): number {
  return Number(datoClubOrganizador(contexto, CAMPO_CLUB_ID, 'la liga'))
}

/** Edición a la que pertenece el participante de la competición, o error si ya no participa. */
async function edicionDelParticipante(client: PoolClient, participanteId: string): Promise<string> {
  const { rows } = await client.query<{ edicion_id: string }>('select edicion_id from liga_participantes where id = $1', [participanteId])
  if (rows.length === 0) throw new Error(ERROR_PARTICIPANTE)
  return rows[0].edicion_id
}

/** Partidos del participante que siguen en juego (un `no_jugado` está anulado: la sincronización lo retira). */
async function partidosDelParticipante(client: PoolClient, participanteId: string): Promise<FilaPartido[]> {
  const edicionId = await edicionDelParticipante(client, participanteId)
  const sets = [1, 2, 3, 4, 5].flatMap((n) => [`lpa.set${n}_local`, `lpa.set${n}_visitante`]).join(', ')
  const { rows } = await client.query<FilaPartido>(
    `select lpa.id, lpa.fecha_hora, lpa.local_id, lpa.visitante_id, lpa.ausente_id, lpa.estado, lpa.sets_local, lpa.sets_visitante, ${sets},
            j.numero as jornada,
            coalesce(pab.nombre, lp.nombre) as pabellon,
            coalesce(pab.direccion, lp.direccion) as direccion,
            coalesce(eql.nombre, pl.nombre) as local_nombre,
            coalesce(eqv.nombre, pv.nombre) as visitante_nombre
       from liga_partidos lpa
       join liga_jornadas j on j.id = lpa.jornada_id
       join liga_pabellones lp on lp.id = j.liga_pabellon_id
       left join pabellones pab on pab.id = lp.pabellon_id
       join liga_participantes pl on pl.id = lpa.local_id
       left join equipos eql on eql.id = pl.equipo_id
       join liga_participantes pv on pv.id = lpa.visitante_id
       left join equipos eqv on eqv.id = pv.equipo_id
      where lpa.edicion_id = $1 and (lpa.local_id = $2 or lpa.visitante_id = $2) and lpa.estado <> 'no_jugado'
      order by lpa.fecha_hora, lpa.franja`,
    [edicionId, participanteId]
  )
  return rows
}

export class LigaAdapter implements CompetitionProvider {
  readonly camposConfiguracion: readonly CampoConfiguracionOrganizador[] = [CAMPO_CLUB_ID]

  constructor(private readonly contexto?: ContextoOrganizador) {}

  /** Los equipos del club (por su id en la liga) que participan en alguna edición de la temporada. */
  async listCompetitions(_temporadaExterna: string): Promise<CompeticionCatalogoDTO[]> {
    const clubId = idClub(this.contexto)
    const temporada = this.contexto!.temporada
    const filas = await conTransaccionSistema(async (client) => {
      const { rows } = await client.query<{ id: string; liga: string; equipo: string }>(
        `select pa.id, prov.nombre as liga, coalesce(eq.nombre, pa.nombre) as equipo
           from liga_participantes pa
           join liga_ediciones ed on ed.id = pa.edicion_id
           join liga_clubes lc on lc.id = pa.liga_club_id and lc.proveedor_id = ed.proveedor_id
           join proveedores_competicion prov on prov.id = ed.proveedor_id
           left join equipos eq on eq.id = pa.equipo_id
          where pa.liga_club_id = $1 and ed.temporada_id = $2
          order by lower(coalesce(eq.nombre, pa.nombre))`,
        [clubId, temporada.id]
      )
      return rows
    })
    return filas.map((f) => ({
      externalId: f.id,
      temporadaExterna: temporada.nombre,
      categoria: null,
      genero: null,
      division: f.liga,
      grupo: f.equipo,
      tipoCompeticion: null,
    }))
  }

  async getFixtures(ref: CompetitionRef): Promise<FixtureDTO[]> {
    const partidos = await conTransaccionSistema((client) => partidosDelParticipante(client, ref.externalId))
    return partidos.map((p): FixtureDTO => {
      const esLocal = p.local_id === ref.externalId
      return {
        externalId: p.id,
        rival: esLocal ? p.visitante_nombre : p.local_nombre,
        fechaHoraISO: new Date(p.fecha_hora).toISOString(),
        esLocal,
        jornada: String(p.jornada),
        lugar: [p.pabellon, p.direccion].filter(Boolean).join(', ') || null,
        clubIdExterno: ref.externalId,
        rivalClubIdExterno: esLocal ? p.visitante_id : p.local_id,
      }
    })
  }

  async getResults(ref: CompetitionRef): Promise<ResultadoDTO[]> {
    // Feature #877: el acta de cada partido finalizado viaja con su resultado.
    const { partidos, actas } = await conTransaccionSistema(async (client) => {
      const partidos = await partidosDelParticipante(client, ref.externalId)
      const actas = new Map<string, ActaLigaClub>()
      for (const p of partidos) {
        if (p.estado !== 'finalizado' || p.sets_local === null || p.sets_visitante === null) continue
        const acta = await obtenerActaPartido(client, p.id)
        if (!acta) continue
        const ausenteNombre = p.ausente_id === p.local_id ? p.local_nombre : p.ausente_id === p.visitante_id ? p.visitante_nombre : null
        actas.set(p.id, { ...acta, localNombre: p.local_nombre, visitanteNombre: p.visitante_nombre, ausenteNombre })
      }
      return { partidos, actas }
    })
    return partidos.map((p): ResultadoDTO => {
      if (p.estado !== 'finalizado' || p.sets_local === null || p.sets_visitante === null) {
        return { externalId: p.id, estado: 'confirmado' }
      }
      const esLocal = p.local_id === ref.externalId
      const detalleSets = [1, 2, 3, 4, 5].flatMap((n) => {
        const local = p[`set${n}_local`]
        const visitante = p[`set${n}_visitante`]
        if (local == null || visitante == null) return []
        return [esLocal ? { favor: local, contra: visitante } : { favor: visitante, contra: local }]
      })
      return {
        externalId: p.id,
        estado: 'finalizado',
        setsFavor: esLocal ? p.sets_local : p.sets_visitante,
        setsContra: esLocal ? p.sets_visitante : p.sets_local,
        ...(detalleSets.length > 0 && { detalleSets }),
        acta: actas.get(p.id) ?? null,
      }
    })
  }

  // Feature #877: todos los partidos de la edición (no solo los del equipo), para
  // «Resultados de la jornada» y el análisis del rival. Local y visitante tal cual.
  async getCompetitionMatches(ref: CompetitionRef): Promise<PartidoCompeticionDTO[]> {
    const partidos = await conTransaccionSistema(async (client) => {
      const edicionId = await edicionDelParticipante(client, ref.externalId)
      const sets = [1, 2, 3, 4, 5].flatMap((n) => [`lpa.set${n}_local`, `lpa.set${n}_visitante`]).join(', ')
      const { rows } = await client.query<FilaPartido>(
        `select lpa.id, lpa.fecha_hora, lpa.local_id, lpa.visitante_id, lpa.ausente_id, lpa.estado, lpa.sets_local, lpa.sets_visitante, ${sets},
                j.numero as jornada,
                coalesce(eql.nombre, pl.nombre) as local_nombre,
                coalesce(eqv.nombre, pv.nombre) as visitante_nombre
           from liga_partidos lpa
           join liga_jornadas j on j.id = lpa.jornada_id
           join liga_participantes pl on pl.id = lpa.local_id
           left join equipos eql on eql.id = pl.equipo_id
           join liga_participantes pv on pv.id = lpa.visitante_id
           left join equipos eqv on eqv.id = pv.equipo_id
          where lpa.edicion_id = $1 and lpa.estado <> 'no_jugado'
          order by lpa.fecha_hora, lpa.franja`,
        [edicionId]
      )
      return rows
    })
    return partidos.map((p): PartidoCompeticionDTO => {
      const base: PartidoCompeticionDTO = {
        externalId: p.id,
        jornada: String(p.jornada),
        fechaHoraISO: new Date(p.fecha_hora).toISOString(),
        fechaPorConfirmar: false,
        localNombre: p.local_nombre,
        localClubIdExterno: p.local_id,
        visitanteNombre: p.visitante_nombre,
        visitanteClubIdExterno: p.visitante_id,
        estado: 'confirmado',
      }
      if (p.estado !== 'finalizado' || p.sets_local === null || p.sets_visitante === null) return base
      const detalleSets = [1, 2, 3, 4, 5].flatMap((n) => {
        const local = p[`set${n}_local`]
        const visitante = p[`set${n}_visitante`]
        return local == null || visitante == null ? [] : [{ local, visitante }]
      })
      return { ...base, estado: 'finalizado', setsLocal: p.sets_local, setsVisitante: p.sets_visitante, ...(detalleSets.length > 0 && { detalleSets }) }
    })
  }

  async getStandings(ref: CompetitionRef): Promise<ClasificacionDTO[]> {
    const clasificacion = await conTransaccionSistema(async (client) =>
      obtenerClasificacionEdicion(client, await edicionDelParticipante(client, ref.externalId))
    )
    return clasificacion.filas.map((f) => ({
      equipoNombre: f.nombre,
      posicion: f.posicion,
      puntos: f.puntos,
      partidosJugados: f.jugados,
      partidosGanados: f.ganados,
      partidosPerdidos: f.perdidos,
      partidosGanados3: f.ganados3,
      partidosGanados2: f.ganados2,
      partidosPerdidos1: f.perdidos1,
      partidosPerdidos0: f.perdidos0,
      setsFavor: f.setsFavor,
      setsContra: f.setsContra,
      puntosFavor: f.puntosFavor,
      puntosContra: f.puntosContra,
      clubIdExterno: f.participanteId,
      esEquipoPropio: f.participanteId === ref.externalId,
    }))
  }
}

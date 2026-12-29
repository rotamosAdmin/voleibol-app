import type { PoolClient } from 'pg'
import { esOtroResultado, type CronologiaPartido, type EventoCronologia, type InicioMarcador, type PuntosSets } from './cronologia'

/**
 * Lo guardado del marcador en directo, con la sesión de quien lo pide
 * (feature #1110). Se ve aunque el club haya desactivado el marcador.
 */

export type ResultadoMarcador = {
  setsLocal: number | null
  setsVisitante: number | null
  puntosSets: PuntosSets | null
  /** Se está anotando: todavía no se ha recogido el final. */
  pendiente: boolean
  conCronologia: boolean
}

/** El resultado que dejó el marcador en cada partido; sin entrada, no se anotó. */
export async function obtenerResultadosMarcador(client: PoolClient, partidoIds: string[]): Promise<Map<string, ResultadoMarcador>> {
  if (partidoIds.length === 0) return new Map()
  const { rows } = await client.query<ResultadoMarcador & { partidoId: string }>(
    `select partido_id as "partidoId", sets_local as "setsLocal", sets_visitante as "setsVisitante",
            puntos_sets as "puntosSets", pendiente, con_cronologia as "conCronologia"
       from resultados_marcador($1::uuid[])`,
    [partidoIds]
  )
  return new Map(rows.map(({ partidoId, ...resultado }) => [partidoId, resultado]))
}

type PartidoConResultado = {
  esLocal: boolean
  estado: string
  setsFavor: number | null
  setsContra: number | null
  detalleSets: { favor: number; contra: number }[] | null
}

/** Lo que el marcador añade a un partido de las listas y del detalle. */
export type CamposMarcador = {
  /** El resultado es el del marcador: aún no hay uno oficial ni puesto a mano. */
  resultadoProvisional?: boolean
  marcadorPendiente?: boolean
  conCronologia?: boolean
}

const ESTADOS_QUE_NO_SE_JUEGAN = ['cancelado', 'aplazado']

/**
 * El partido con lo que dejó el marcador. Su resultado solo se usa si no hay
 * otro: manda siempre el oficial o el puesto a mano. No cambia el estado.
 */
export function conResultadoMarcador<T extends PartidoConResultado>(partido: T, marcador: ResultadoMarcador | undefined): T & CamposMarcador {
  if (!marcador) return partido
  const campos: CamposMarcador = { marcadorPendiente: marcador.pendiente, conCronologia: marcador.conCronologia }
  const { setsLocal, setsVisitante, puntosSets } = marcador
  const tieneResultado = partido.setsFavor !== null || partido.setsContra !== null
  if (setsLocal === null || setsVisitante === null || tieneResultado || ESTADOS_QUE_NO_SE_JUEGAN.includes(partido.estado)) return { ...partido, ...campos }

  const [setsFavor, setsContra] = partido.esLocal ? [setsLocal, setsVisitante] : [setsVisitante, setsLocal]
  // El desglose va seguido desde el primer set: si falta alguno, no se enseña.
  const completos = puntosSets?.every((s) => s !== null) ? puntosSets : null
  return {
    ...partido,
    ...campos,
    resultadoProvisional: true,
    setsFavor,
    setsContra,
    detalleSets: completos?.length
      ? completos.map((s) => (partido.esLocal ? { favor: s!.local, contra: s!.visitante } : { favor: s!.visitante, contra: s!.local }))
      : null,
  }
}

type FilaCronologia = {
  terminado: boolean
  setsLocal: number | null
  setsVisitante: number | null
  puntosSets: PuntosSets | null
  inicio: InicioMarcador | null
  cronologia: EventoCronologia[]
}

type FilaPartido = { es_local: boolean; rival: string; equipo_nombre: string; sets_favor: number | null; sets_contra: number | null } & Record<
  `set${1 | 2 | 3 | 4 | 5}_${'favor' | 'contra'}`,
  number | null
>

/** La cronología de un partido, o `null` si no la hay o quien la pide no puede verla (`cronologia_marcador()`). */
export async function obtenerCronologiaPartido(client: PoolClient, partidoId: string): Promise<CronologiaPartido | null> {
  const {
    rows: [guardada],
  } = await client.query<FilaCronologia>(
    `select terminado, sets_local as "setsLocal", sets_visitante as "setsVisitante", puntos_sets as "puntosSets", inicio, cronologia
       from cronologia_marcador($1)`,
    [partidoId]
  )
  if (!guardada) return null
  const {
    rows: [partido],
  } = await client.query<FilaPartido>(
    `select d.es_local, d.rival, d.equipo_nombre, p.sets_favor, p.sets_contra,
            p.set1_favor, p.set1_contra, p.set2_favor, p.set2_contra, p.set3_favor, p.set3_contra,
            p.set4_favor, p.set4_contra, p.set5_favor, p.set5_contra
       from partidos_detalle d join partidos p on p.id = d.id
      where d.id = $1`,
    [partidoId]
  )
  if (!partido) return null

  const puntosSets = guardada.puntosSets ?? []
  return {
    ...guardada,
    puntosSets,
    localNombre: partido.es_local ? partido.equipo_nombre : partido.rival,
    visitanteNombre: partido.es_local ? partido.rival : partido.equipo_nombre,
    otroResultado: hayOtroResultado(guardada, puntosSets, partido),
  }
}

function hayOtroResultado({ setsLocal, setsVisitante }: FilaCronologia, puntosSets: PuntosSets, partido: FilaPartido): boolean {
  if (setsLocal === null || setsVisitante === null || partido.sets_favor === null || partido.sets_contra === null) return false
  const desdeCasa = (favor: number, contra: number) => (partido.es_local ? { local: favor, visitante: contra } : { local: contra, visitante: favor })
  const oficiales: { local: number; visitante: number }[] = []
  for (const n of [1, 2, 3, 4, 5] as const) {
    const [favor, contra] = [partido[`set${n}_favor`], partido[`set${n}_contra`]]
    if (favor === null || contra === null) break
    oficiales.push(desdeCasa(favor, contra))
  }
  return esOtroResultado(
    { local: setsLocal, visitante: setsVisitante, puntosSets },
    { ...desdeCasa(partido.sets_favor, partido.sets_contra), puntosSets: oficiales }
  )
}

import type { PoolClient } from 'pg'
import { errorDeSet, avisoCambioPuntos, type EquipoLiga, type TipoAnotacionPuntos } from './resultadoPartidoLiga'
import { NUMEROS_SET, obtenerPartido } from './partidosLigaVista'

/** Acta de un partido (feature #876): quién lo arbitró, las horas, los sets y las correcciones. */
export type ActaPartidoLiga = {
  inicioEn: string | null
  finEn: string | null
  /** Nombre de quien lo empezó. */
  arbitroInicia: string | null
  /** Nombre de quien lo finalizó, solo si no es quien lo empezó. */
  arbitroFinaliza: string | null
  sets: {
    local: number
    visitante: number
    inicioEn: string | null
    finEn: string | null
    /**
     * Cómo se fueron sumando los puntos (marcador tras cada anotación), solo
     * si se anotaron con el + y el −; vacío si solo se escribió el contaje final.
     */
    puntos: { tipo: TipoAnotacionPuntos; local: number; visitante: number; en: string; irregular: boolean }[]
    /**
     * Puntos irregulares aceptados por el árbitro (feature #876): el set
     * terminó incumpliendo las reglas de la edición (22-20 en un set a 25) o
     * alguna anotación no se puede dar jugando (27-20, un punto tras terminar).
     */
    irregular: boolean
    /**
     * Tiempos muertos del set (feature #1019): el equipo que lo pidió y la
     * hora, en orden. Opcional porque las actas que el club guardó antes no
     * lo traen (`partidos.acta_liga`).
     */
    tiemposMuertos?: { equipo: EquipoLiga; en: string }[]
  }[]
  /** Nombre (`null` si la persona ya no existe) y hora de cada corrección posterior a la finalización, de la más antigua a la más reciente. */
  correcciones: { nombre: string | null; en: string }[]
}

type FilaActa = { inicio_en: Date | string | null; fin_en: Date | string | null; arbitro_inicia: string | null; arbitro_finaliza: string | null } & Record<
  `set${1 | 2 | 3 | 4 | 5}_${'local' | 'visitante' | 'inicio_en' | 'fin_en'}`,
  number | Date | string | null
>

/** Instante de una columna `timestamptz` (según el parser del pool llega como `Date` o como texto) en ISO, o `null`. */
function iso(valor: Date | string | number | null): string | null {
  return typeof valor === 'number' || valor === null ? null : new Date(valor).toISOString()
}

/** Acta de un partido de liga por id, o `null` si no existe. El permiso lo comprueba el llamante. */
export async function obtenerActaPartido(client: PoolClient, partidoId: string): Promise<ActaPartidoLiga | null> {
  const encontrado = await obtenerPartido(client, partidoId)
  if (!encontrado) return null
  const reglas = encontrado.vista.reglas
  const columnasSet = NUMEROS_SET.flatMap((n) => [`lpa.set${n}_local`, `lpa.set${n}_visitante`, `lpa.set${n}_inicio_en`, `lpa.set${n}_fin_en`]).join(', ')
  const { rows } = await client.query<FilaActa>(
    `select lpa.inicio_en, lpa.fin_en, pi.nombre as arbitro_inicia, pf.nombre as arbitro_finaliza, ${columnasSet}
       from liga_partidos lpa
       left join personas pi on pi.id = lpa.arbitro_inicia_id
       left join personas pf on pf.id = lpa.arbitro_finaliza_id
      where lpa.id = $1`,
    [partidoId]
  )
  const fila = rows[0]
  if (!fila) return null
  const sets: ActaPartidoLiga['sets'] = []
  for (const n of NUMEROS_SET) {
    const local = fila[`set${n}_local`]
    const visitante = fila[`set${n}_visitante`]
    if (typeof local !== 'number' || typeof visitante !== 'number') break
    const finEn = iso(fila[`set${n}_fin_en`])
    // Un set sin hora de fin sigue en juego: un 10-8 no es irregular, está sin terminar.
    sets.push({
      local,
      visitante,
      inicioEn: iso(fila[`set${n}_inicio_en`]),
      finEn,
      puntos: [],
      irregular: finEn !== null && errorDeSet(reglas, n - 1, { local, visitante }) !== null,
      tiemposMuertos: [],
    })
  }
  const { rows: anotaciones } = await client.query<{ set_numero: number; tipo: TipoAnotacionPuntos; puntos_local: number; puntos_visitante: number; creado_en: Date | string }>(
    'select set_numero, tipo, puntos_local, puntos_visitante, creado_en from liga_partidos_puntos where partido_id = $1 order by set_numero, id',
    [partidoId]
  )
  for (const a of anotaciones) {
    const set = sets[a.set_numero - 1]
    if (!set) continue
    const previa = set.puntos.at(-1) ?? { local: 0, visitante: 0 }
    const irregular =
      avisoCambioPuntos(reglas, a.set_numero - 1, previa, { local: a.puntos_local, visitante: a.puntos_visitante }, a.tipo === 'manual' ? 'manual' : 'paso') !== null
    set.puntos.push({ tipo: a.tipo, local: a.puntos_local, visitante: a.puntos_visitante, en: new Date(a.creado_en).toISOString(), irregular })
  }
  // Irregular es cómo queda el set, no cómo pasó por él: si se corrigió y la última anotación es regular, deja de estarlo.
  for (const set of sets) {
    if (!set.irregular && set.puntos.at(-1)?.irregular) set.irregular = true
    if (!set.irregular) for (const p of set.puntos) p.irregular = false
  }
  // Un set solo escrito a mano no tiene evolución que contar: el acta refleja su contaje final.
  for (const set of sets) {
    if (!set.puntos.some((p) => p.tipo !== 'manual')) set.puntos = []
  }
  const { rows: tiemposMuertos } = await client.query<{ set_numero: number; equipo: EquipoLiga; creado_en: Date | string }>(
    'select set_numero, equipo, creado_en from liga_partidos_tiempos_muertos where partido_id = $1 order by set_numero, id',
    [partidoId]
  )
  for (const t of tiemposMuertos) sets[t.set_numero - 1]?.tiemposMuertos?.push({ equipo: t.equipo, en: new Date(t.creado_en).toISOString() })
  const { rows: correcciones } = await client.query<{ nombre: string | null; creada_en: Date | string }>(
    `select p.nombre, c.creada_en
       from liga_partidos_correcciones c
       left join personas p on p.id = c.persona_id
      where c.partido_id = $1
      order by c.creada_en`,
    [partidoId]
  )
  return {
    inicioEn: iso(fila.inicio_en),
    finEn: iso(fila.fin_en),
    arbitroInicia: fila.arbitro_inicia,
    arbitroFinaliza: fila.arbitro_finaliza,
    sets,
    correcciones: correcciones.map((c) => ({ nombre: c.nombre, en: new Date(c.creada_en).toISOString() })),
  }
}

import type { PoolClient } from 'pg'
import { normalizarNombreEquipo } from '@/lib/competiciones/filaRivalClasificacion'

/**
 * Un partido entre dos equipos del club (un «derbi») se guarda como dos filas
 * de `partidos`, una por equipo (calendario, convocatoria y asistencia de cada
 * uno), con el mismo `external_id` —el id del partido en el proveedor— en la
 * competición de cada equipo. En las listas generales (Partidos, Hoy,
 * Próximos partidos y la web pública) debe verse una sola vez y con los dos
 * equipos resaltados.
 *
 * Una sola regla para las cuatro fuentes con id de partido propio: liga,
 * FMVB, RFEVB y Clupik (`csv` y `manual` no garantizan que el id sea único).
 */
const ADAPTADORES_CON_ID_DE_PARTIDO = ['liga', 'fmvb', 'rfevb', 'clupik']

/** Clave de un partido del proveedor, igual en las dos filas de un derbi: `proveedor_id:external_id`. */
const SQL_CLAVE = `c.proveedor_id::text || ':' || p.external_id`

/**
 * Columna `derbi_clave` de una consulta con `partidos p`, `competiciones c` y
 * `proveedores_competicion pc`. Es la clave de un posible derbi: solo lo es
 * si otra copia comparte clave y el rival es del club (`derbisDeLasClaves`).
 */
export const SQL_DERBI_CLAVE = `case when pc.adaptador in (${ADAPTADORES_CON_ID_DE_PARTIDO.map((a) => `'${a}'`).join(', ')}) and p.external_id is not null then ${SQL_CLAVE} end as derbi_clave`

/** Una copia (la fila de un equipo) de un partido del proveedor. */
export type CopiaDePartido = {
  clave: string
  rival: string
  clubIdExterno: string | null
  rivalClubIdExterno: string | null
}

/**
 * Las claves que son un derbi: las que tienen dos o más copias y en las que el
 * rival es del club. Dos copias pueden no serlo: con dos equipos del club en
 * el mismo grupo federado, la competición de cada uno importa también los
 * partidos del otro contra terceros. Un derbi se reconoce porque:
 * - en federado (FMVB, RFEVB) los dos lados son el mismo club
 *   (`club_id_externo` = `rival_club_id_externo`), o
 * - en liga y ADS cada copia tiene un rival distinto (cada equipo ve al otro).
 */
export function clavesDeDerbi(copias: CopiaDePartido[]): Set<string> {
  const porClave = new Map<string, CopiaDePartido[]>()
  for (const copia of copias) porClave.set(copia.clave, [...(porClave.get(copia.clave) ?? []), copia])

  const derbis = new Set<string>()
  for (const [clave, grupo] of porClave) {
    if (grupo.length < 2) continue
    const mismoClub = grupo.some((c) => c.clubIdExterno && c.clubIdExterno === c.rivalClubIdExterno)
    const rivalesDistintos = new Set(grupo.map((c) => normalizarNombreEquipo(c.rival))).size > 1
    if (mismoClub || rivalesDistintos) derbis.add(clave)
  }
  return derbis
}

/**
 * De esas claves, las que son un derbi. Consulta todas las copias del club, no
 * solo las de la lista (un entrenador de uno solo de los equipos no tiene la
 * otra en su ámbito).
 */
export async function derbisDeLasClaves(client: PoolClient, claves: (string | null | undefined)[]): Promise<Set<string>> {
  const buscadas = new Set(claves.filter((c): c is string => !!c))
  if (buscadas.size === 0) return new Set()

  const idsExternos = [...new Set([...buscadas].map((c) => c.slice(c.indexOf(':') + 1)))]
  const { rows } = await client.query<{ clave: string; rival: string; club_id_externo: string | null; rival_club_id_externo: string | null }>(
    `select ${SQL_CLAVE} as clave, p.rival, p.club_id_externo, p.rival_club_id_externo
       from partidos p
       join competiciones c on c.id = p.competicion_id
       join proveedores_competicion pc on pc.id = c.proveedor_id
      where p.external_id = any($1::text[]) and pc.adaptador = any($2::text[])`,
    [idsExternos, ADAPTADORES_CON_ID_DE_PARTIDO]
  )
  return clavesDeDerbi(
    rows
      .filter((r) => buscadas.has(r.clave))
      .map((r) => ({ clave: r.clave, rival: r.rival, clubIdExterno: r.club_id_externo, rivalClubIdExterno: r.rival_club_id_externo }))
  )
}

/**
 * Deja una sola fila por derbi, la de menor id de las que ya estén cargadas
 * (así un entrenador de uno solo de los equipos sigue viendo el derbi en su
 * ámbito). `claveDe` devuelve la clave de un derbi, o `null` si la fila no lo es.
 */
export function sinDerbisRepetidos<T extends { id: string }>(filas: T[], claveDe: (fila: T) => string | null | undefined): T[] {
  const elegida = new Map<string, T>()
  for (const fila of filas) {
    const clave = claveDe(fila)
    if (!clave) continue
    const actual = elegida.get(clave)
    if (!actual || fila.id < actual.id) elegida.set(clave, fila)
  }
  return filas.filter((fila) => {
    const clave = claveDe(fila)
    return !clave || elegida.get(clave) === fila
  })
}

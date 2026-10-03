import type { PoolClient } from 'pg'
import { conTransaccionSistema } from './db/conTransaccion'

export type TipoTextoLegal = 'privacidad'

export type TextoLegal = {
  id: string
  tipo: TipoTextoLegal
  version: number
  /** Markdown ya relleno con los datos del club (sin marcadores `{{...}}`). */
  contenido: string
  hash: string
  /** Texto ISO, no `Date`: lib/db/pool.ts desactiva el parseo de timestamptz. */
  vigenteDesde: string
}

/**
 * Versión vigente de un texto legal del club (feature #577, épica #572):
 * la de `vigente_desde` más reciente que ya haya llegado — una versión
 * insertada con fecha futura no cuenta hasta entonces. `null` si el club
 * todavía no tiene ninguna (p. ej. un club nuevo sin datos del responsable,
 * migración 577-textos-legales). Mismo criterio de club único que
 * obtenerClubActual() (lib/club.ts).
 *
 * Recibe el `client` para que la #578 la pueda llamar dentro de la misma
 * transacción que registra el acuse, y los tests dentro de una transacción
 * que se deshace (las filas son inmutables, no se pueden borrar después).
 */
export async function consultarTextoLegalVigente(client: PoolClient, tipo: TipoTextoLegal): Promise<TextoLegal | null> {
  const { rows } = await client.query<TextoLegal>(
    `select id, tipo, version, contenido, hash, vigente_desde as "vigenteDesde"
     from textos_legales
     where club_id = club_unico_id() and tipo = $1 and vigente_desde <= now()
     order by vigente_desde desc, version desc
     limit 1`,
    [tipo],
  )
  return rows[0] ?? null
}

export async function obtenerTextoLegalVigente(tipo: TipoTextoLegal): Promise<TextoLegal | null> {
  return conTransaccionSistema((client) => consultarTextoLegalVigente(client, tipo))
}

export type FilaPrimeraCapa = { etiqueta: string; valor: string }

const TITULO_PRIMERA_CAPA = '## Información básica sobre protección de datos'

/**
 * Primera capa de la política (tabla "Información básica", ver las notas de
 * compliance/03-plantilla-politica-privacidad.md) como pares etiqueta/valor,
 * sin el Markdown en línea — la usa el email de invitación
 * (lib/auth/invitacion.ts), que no puede pintar Markdown, y la usará la
 * pantalla de acuse (#578). Sale del propio texto versionado, no de una
 * copia aparte, para que lo que dice el email sea exactamente lo publicado.
 * La fila "Más información" ("En esta página") no tiene sentido fuera de la
 * página: la omite, quien llama pone el enlace.
 */
export function extraerPrimeraCapa(contenido: string): FilaPrimeraCapa[] {
  const inicio = contenido.indexOf(TITULO_PRIMERA_CAPA)
  if (inicio === -1) return []

  const filas: FilaPrimeraCapa[] = []
  for (const linea of contenido.slice(inicio + TITULO_PRIMERA_CAPA.length).split('\n')) {
    const recortada = linea.trim()
    if (recortada.startsWith('#') || recortada === '---') break
    if (!recortada.startsWith('|')) continue

    const celdas = recortada.slice(1, recortada.endsWith('|') ? -1 : undefined).split('|').map(limpiarMarkdown)
    const [etiqueta, valor] = celdas
    if (!etiqueta || !valor || /^-+$/.test(etiqueta) || etiqueta === 'Más información') continue
    filas.push({ etiqueta, valor })
  }
  return filas
}

function limpiarMarkdown(celda: string): string {
  return celda.replace(/\*\*|`/g, '').trim()
}

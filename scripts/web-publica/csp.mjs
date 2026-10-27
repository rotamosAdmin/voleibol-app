/**
 * CSP de la web pública (techdebt #1036). GitHub Pages no deja poner
 * cabeceras, así que va como `<meta http-equiv="Content-Security-Policy">` en
 * cada HTML que deja `empaquetar.mjs`. La exportación estática de Next lleva
 * unos pocos scripts en línea (el arranque de Turbopack y el flujo RSC de
 * cada página): se admiten por hash, calculado sobre el HTML ya generado.
 * Ni `'unsafe-inline'` ni `eval` en los scripts.
 *
 * Con `<meta>` no valen `frame-ancestors`, `report-uri` ni `sandbox`.
 */
import { createHash } from 'node:crypto'

const SCRIPT_EN_LINEA = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g
const CSP_EXISTENTE = /<meta http-equiv="Content-Security-Policy"[^>]*\/?>/

/** Origen (`https://app.club.es`) de cada `appUrl` de `WEB_PUBLICA_CLUBES` (JSON); lo que no es una URL se ignora. */
export function origenesDeApps(clubesJson) {
  if (!clubesJson) return []
  let clubes
  try {
    clubes = JSON.parse(clubesJson)
  } catch {
    return []
  }
  if (!Array.isArray(clubes)) return []
  const origenes = new Set()
  for (const club of clubes) {
    if (typeof club?.appUrl !== 'string') continue
    try {
      origenes.add(new URL(club.appUrl).origin)
    } catch {
      // appUrl mal escrita: esa app no contará visitas, pero no rompe la compilación
    }
  }
  return [...origenes].sort()
}

/** Hashes (`'sha256-…'`) de los scripts en línea de un HTML. */
export function hashesDeScriptsEnLinea(html) {
  const hashes = new Set()
  for (const [, contenido] of html.matchAll(SCRIPT_EN_LINEA)) {
    if (contenido.trim() === '') continue
    hashes.add(`'sha256-${createHash('sha256').update(contenido).digest('base64')}'`)
  }
  return [...hashes]
}

/**
 * Política de una página. `connect-src` es el propio origen (`datos.json` y
 * las precargas de Next) más las apps de los clubes, a las que avisa del
 * contador de visitas (feature #774). Los estilos admiten `'unsafe-inline'`
 * por los `style={{…}}` de los componentes; las fuentes de `next/font` se
 * sirven desde `_next/static`; las imágenes son escudos y logotipos copiados
 * junto a la web, y `data:` por si algún icono va incrustado.
 */
export function politicaWebPublica({ hashesScripts, origenesApps }) {
  return [
    "default-src 'self'",
    `script-src 'self' ${hashesScripts.join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self' ${origenesApps.join(' ')}`.trim(),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
}

/** `html` con su `<meta>` de CSP como primer elemento del `<head>` (sustituye el que ya tuviera). */
export function conCspEnHtml(html, origenesApps) {
  const sinCsp = html.replace(CSP_EXISTENTE, '')
  const cabecera = sinCsp.match(/<head[^>]*>/)
  if (!cabecera) throw new Error('El HTML no tiene <head>: no se puede poner la CSP.')
  const politica = politicaWebPublica({ hashesScripts: hashesDeScriptsEnLinea(sinCsp), origenesApps })
  const meta = `<meta http-equiv="Content-Security-Policy" content="${politica}"/>`
  const fin = cabecera.index + cabecera[0].length
  return sinCsp.slice(0, fin) + meta + sinCsp.slice(fin)
}

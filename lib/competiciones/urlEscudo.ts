/**
 * URL del escudo de un club de un proveedor de competición (`fmvb`/`rfevb`
 * y el id de club en ese proveedor) — antes escrita a mano en cada
 * componente como `/api/escudos/${proveedor}/${clubIdExterno}`.
 *
 * Feature #728: en la web pública (exportación estática, sin servidor ni
 * `/api`), el escudo es un fichero que descarga el script de datos junto a
 * `datos.json`, en la carpeta del club. La ruta es relativa a la página
 * (`trailingSlash`): sirve igual en `/<slug>/` y en `/<slug>/clasificacion/`
 * gracias al `../` de esa segunda (ver `prefijoWebPublica`). `NEXT_PUBLIC_*`
 * se fija al compilar, así que la app normal no cambia.
 */
export function urlEscudo(proveedorCode: string, clubIdExterno: string): string {
  if (process.env.NEXT_PUBLIC_WEB_PUBLICA === '1') {
    return `${prefijoWebPublica()}escudos/${nombreFicheroEscudo(proveedorCode, clubIdExterno)}`
  }
  return `/api/escudos/${proveedorCode}/${clubIdExterno}`
}

/** Nombre del fichero de un escudo en la carpeta del club de la web pública (siempre PNG: lo convierte el script de datos). */
export function nombreFicheroEscudo(proveedorCode: string, clubIdExterno: string): string {
  return `${proveedorCode}-${clubIdExterno}.png`.replace(/[^\w.-]/g, '_')
}

/**
 * Ruta de la carpeta del club desde la página actual de la web pública:
 * `''` en `/<slug>/` y `'../'` en una subpágina (`/<slug>/clasificacion/`).
 * Se calcula en el navegador; en el prerender (sin `window`) no hay escudos
 * que pintar, porque los datos llegan después desde `datos.json`.
 */
export function prefijoWebPublica(): string {
  if (typeof window === 'undefined') return ''
  const segmentos = window.location.pathname.split('/').filter(Boolean)
  return '../'.repeat(Math.max(0, segmentos.length - 1))
}

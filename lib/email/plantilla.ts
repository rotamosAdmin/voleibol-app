import { NOMBRE_PRODUCTO } from '@/lib/producto'
import type { ColoresEmail } from './coloresEmail'

/**
 * Plantilla común de los emails HTML: contenedor, título, bloques de
 * contenido y pie "Enviado con Rotamos". Cada email solo aporta su contenido
 * (su texto plano y la lista de bloques); ninguno escribe a mano el estilo de
 * la cabecera, el contenedor o el pie. Los colores salen de `ColoresEmail`
 * (`obtenerColoresEmail()`), nunca de un hex escrito aquí.
 *
 * Todo texto que reciben los bloques se escapa aquí, en un solo sitio. La
 * única entrada que se toma como HTML ya hecho es `detalle` de `filaEmail`,
 * que debe venir de otro bloque (`etiquetaEmail`).
 */

const FUENTE = 'font-family: Arial, Helvetica, sans-serif;'

/** Evita que un texto con `< > & "` rompa el HTML del correo o inyecte nada raro. */
export function escaparHtml(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * Línea final "Enviado con Rotamos" de todo email saliente (feature #733),
 * en texto plano y en HTML, discreta (`textoSecundario`): el remitente y el
 * contenido son del club; esto solo dice con qué aplicación se envía.
 * `componerEmail` la añade al final del `text` y del `html`.
 */
export function pieEmail(colores: ColoresEmail): { text: string; html: string } {
  return {
    text: `\n\n--\nEnviado con ${NOMBRE_PRODUCTO}`,
    html: `
      <p style="${FUENTE} max-width: 480px; margin:24px 0 0; padding-top:12px; border-top:1px solid ${colores.borde}; font-size:12px; color:${colores.textoSecundario};">Enviado con ${NOMBRE_PRODUCTO}</p>
    `,
  }
}

/** Párrafo de texto (14 px). */
export function parrafoEmail(texto: string, margen = '0 0 8px'): string {
  return `<p style="margin:${margen}; font-size:14px;">${escaparHtml(texto)}</p>`
}

/** Fila «**etiqueta:** valor», con un `detalle` opcional (p. ej. `etiquetaEmail`) tras el valor. */
export function filaEmail(
  etiqueta: string,
  valor?: string,
  opciones: { margen?: string; detalle?: string } = {},
): string {
  const { margen = '0 0 8px', detalle = '' } = opciones
  const contenido = valor === undefined ? '' : ` ${escaparHtml(valor)}`
  return `<p style="margin:${margen}; font-size:14px;"><strong>${escaparHtml(etiqueta)}:</strong>${contenido}${detalle}</p>`
}

/** Etiqueta pequeña en línea, p. ej. la duración de un entrenamiento. */
export function etiquetaEmail(colores: ColoresEmail, texto: string): string {
  return `<span style="font-size:11px; color:${colores.textoSecundario}; background:${colores.fondoEtiqueta}; border-radius:4px; padding:1px 6px; margin-left:6px;">${escaparHtml(texto)}</span>`
}

/** Nota discreta (13 px, `textoSecundario`): fechas, «si no has sido tú…». */
export function notaEmail(colores: ColoresEmail, texto: string, margen = '0'): string {
  return `<p style="margin:${margen}; font-size:13px; color:${colores.textoSecundario};">${escaparHtml(texto)}</p>`
}

/** Aviso destacado (como `bg-competicion/20 text-ink` en la app). */
export function avisoEmail(colores: ColoresEmail, texto: string): string {
  return `<p style="margin:16px 0 0; font-size:13px; color:${colores.textoAviso}; background:${colores.fondoAviso}; padding:10px 12px; border-radius:8px;">${escaparHtml(texto)}</p>`
}

/** Enlace mostrado entero (la URL es también su texto). */
export function enlaceEmail(colores: ColoresEmail, url: string): string {
  const destino = escaparHtml(url)
  return `<p style="margin:0 0 16px;"><a href="${destino}" style="color:${colores.primario};">${destino}</a></p>`
}

/**
 * Compone el email: `texto` (su versión en texto plano) y `cuerpo` (los
 * bloques en HTML, ya unidos) dentro del contenedor con título y subtítulo
 * opcional, y añade el pie a ambas versiones.
 */
export function componerEmail(datos: {
  colores: ColoresEmail
  titulo: string
  subtitulo?: string
  texto: string
  cuerpo: string
}): { text: string; html: string } {
  const { colores, titulo, subtitulo, texto, cuerpo } = datos
  const pie = pieEmail(colores)
  const margenTitulo = subtitulo === undefined ? '0 0 16px' : '0 0 4px'
  const cabecera = `<h2 style="color:${colores.primario}; margin:${margenTitulo}; font-size:18px;">${escaparHtml(titulo)}</h2>`
  const bajada =
    subtitulo === undefined
      ? ''
      : `<p style="margin:0 0 16px; color:${colores.textoSecundario}; font-size:14px;">${escaparHtml(subtitulo)}</p>`

  return {
    text: texto + pie.text,
    html: `
      <div style="${FUENTE} color: ${colores.texto}; max-width: 480px;">
        ${cabecera}
        ${bajada}
        ${cuerpo}
      </div>
      ${pie.html}
    `,
  }
}

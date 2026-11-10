import { parse, type DefaultTreeAdapterTypes } from 'parse5'
import { ErrorDeNegocio } from '@/lib/actions/erroresBD'

// Lectura de las páginas de Clupik (calendario y clasificación de un grupo)
// que el admin guarda desde su navegador y sube a Storage (almacenClupik.ts),
// con un analizador de HTML, sin expresiones regulares sobre el documento. Es
// texto de un tercero: solo se extraen textos, ids numéricos y la clave del
// escudo, y una fila que no trae lo que se espera hace fallar la
// sincronización (un cambio de la web se ve como error, no como datos falsos).

type Nodo = DefaultTreeAdapterTypes.ChildNode | DefaultTreeAdapterTypes.Document
type Elemento = DefaultTreeAdapterTypes.Element

/** Un equipo tal como sale en el calendario: nombre y clave de su escudo (la comparten los equipos del mismo club). */
export type EquipoClupik = { nombre: string; escudo: string | null }

export type PartidoClupik = {
  externalId: string
  jornada: string | null
  /** Instante del partido; `null` si Clupik todavía no le ha puesto hora. */
  fechaHoraISO: string | null
  /** Fecha de la jornada (`YYYY-MM-DD`), la de referencia de un partido sin hora. */
  fechaJornada: string | null
  lugar: string | null
  local: EquipoClupik
  visitante: EquipoClupik
  /** Sets de cada equipo; `null` si no se ha jugado. */
  sets: { local: number; visitante: number } | null
  detalleSets: { local: number; visitante: number }[]
}

export type FilaClasificacionClupik = {
  /** Id del equipo en Clupik (`/team/<id>`). */
  equipoId: string
  nombre: string
  escudo: string | null
  posicion: number | null
  puntos: number | null
  jugados: number | null
  ganados: number | null
  perdidos: number | null
  setsFavor: number | null
  setsContra: number | null
  puntosFavor: number | null
}

const ERROR_FORMATO = 'Clupik ha cambiado el formato de su página'

/** Clave de una miniatura de `cdn.leverade.com` (`/thumbnails/<clave>.30x30.jpg`). */
const RE_MINIATURA = /^\/thumbnails\/([A-Za-z0-9]{1,40})\.\d+x\d+[.\w]*$/
const RE_PARTIDO = /^\/[a-z]{2}\/tournament\/\d+\/match\/(\d{1,20})\/results$/
const RE_EQUIPO = /^\/[a-z]{2}\/team\/(\d{1,20})$/
/** Dirección de una página de un grupo: su clasificación (el grupo puede faltar: el primero) o su calendario. */
const RE_PAGINA_GRUPO = /^\/[a-z]{2}\/tournament\/(\d{1,20})\/(ranking|calendar)(?:\/(\d{1,20}))?(\/all)?$/
/** `data-sort` de la fecha: «2 2026-02-07 08:30:00 …», en UTC (el texto visible dice siempre «GMT+1»). */
const RE_FECHA_UTC = /^\d+ (\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2}):\d{2}\b/
const RE_JORNADA = /\bJornada\s+(\d{1,3})\b/
const RE_FECHA_JORNADA = /\b(\d{2})\/(\d{2})\/(\d{2})\b/

function esElemento(nodo: Nodo): nodo is Elemento {
  return 'tagName' in nodo
}

function hijos(nodo: Nodo): Nodo[] {
  return 'childNodes' in nodo ? nodo.childNodes : []
}

function atributo(el: Elemento, nombre: string): string | null {
  return el.attrs.find((a) => a.name === nombre)?.value ?? null
}

function tieneClase(el: Elemento, clase: string): boolean {
  return (atributo(el, 'class') ?? '').split(/\s+/).includes(clase)
}

/** Elementos descendientes que cumplen `cumple`, en orden de documento. */
function buscarTodos(raiz: Nodo, cumple: (el: Elemento) => boolean): Elemento[] {
  const encontrados: Elemento[] = []
  const pendientes = [...hijos(raiz)].reverse()
  while (pendientes.length > 0) {
    const nodo = pendientes.pop()!
    if (esElemento(nodo) && cumple(nodo)) encontrados.push(nodo)
    pendientes.push(...[...hijos(nodo)].reverse())
  }
  return encontrados
}

function buscar(raiz: Nodo, cumple: (el: Elemento) => boolean): Elemento | null {
  return buscarTodos(raiz, cumple)[0] ?? null
}

function porEtiquetaYClase(etiqueta: string, clase?: string) {
  return (el: Elemento) => el.tagName === etiqueta && (!clase || tieneClase(el, clase))
}

/** Texto de un nodo, con los espacios normalizados. */
function texto(nodo: Nodo): string {
  if (nodo.nodeName === '#text') return (nodo as DefaultTreeAdapterTypes.TextNode).value.replace(/\s+/g, ' ')
  return hijos(nodo).map(texto).join('').replace(/\s+/g, ' ').trim()
}

/** Texto propio de un elemento, sin el de sus hijos (el nombre en la clasificación va tras la imagen). */
function textoPropio(el: Elemento): string {
  return hijos(el)
    .filter((n) => n.nodeName === '#text')
    .map(texto)
    .join('')
    .trim()
}

function rutaDe(href: string | null): string | null {
  if (!href) return null
  try {
    const url = new URL(href, 'https://clupik.pro')
    return url.host === 'clupik.pro' ? url.pathname : null
  } catch {
    return null
  }
}

function escudoDe(img: Elemento | null): string | null {
  const src = img && atributo(img, 'src')
  if (!src) return null
  try {
    const url = new URL(src)
    if (url.protocol !== 'https:' || url.host !== 'cdn.leverade.com') return null
    return RE_MINIATURA.exec(url.pathname)?.[1] ?? null
  } catch {
    return null
  }
}

function entero(valor: string): number | null {
  return /^\d{1,6}$/.test(valor.trim()) ? Number(valor.trim()) : null
}

function celda(fila: Elemento, clase: string): Elemento | null {
  return buscar(fila, porEtiquetaYClase('td', `colstyle-${clase}`))
}

function enteroDeCelda(fila: Elemento, clase: string): number | null {
  const td = celda(fila, clase)
  return td ? entero(texto(td)) : null
}

function filasDeTabla(documento: Nodo): Elemento[] {
  return buscarTodos(documento, porEtiquetaYClase('tbody')).flatMap((tbody) => hijos(tbody).filter(esElemento).filter((n) => n.tagName === 'tr'))
}

function fallo(detalle: string): never {
  throw new ErrorDeNegocio(`${ERROR_FORMATO} (${detalle}).`)
}

function equiposDeFila(fila: Elemento): EquipoClupik[] {
  const td = celda(fila, 'equipo')
  if (!td) return []
  return hijos(td)
    .filter(esElemento)
    .filter((el) => el.tagName === 'span' && buscar(el, porEtiquetaYClase('span', 'ellipsis')))
    .map((el) => ({
      nombre: texto(buscar(el, porEtiquetaYClase('span', 'ellipsis'))!),
      escudo: escudoDe(buscar(el, porEtiquetaYClase('img'))),
    }))
}

/** Sets (primer bloque, en negrita) y puntos de cada set; un set sin jugar viene como «‐». */
function resultadoDeFila(fila: Elemento): Pick<PartidoClupik, 'sets' | 'detalleSets'> {
  const td = celda(fila, 'parciales')
  const pares = (td ? buscarTodos(td, porEtiquetaYClase('span', 'vertical-result')) : []).map((bloque) =>
    buscarTodos(bloque, porEtiquetaYClase('span', 'partial-result')).map((s) => entero(texto(s)))
  )
  const [sets, ...puntos] = pares
  if (!sets || sets[0] == null || sets[1] == null) return { sets: null, detalleSets: [] }
  const detalleSets = puntos.flatMap(([local, visitante]) => (local == null || visitante == null ? [] : [{ local, visitante }]))
  return { sets: { local: sets[0], visitante: sets[1] }, detalleSets }
}

function fechaDeFila(fila: Elemento): { fechaHoraISO: string | null; lugar: string | null } {
  const td = celda(fila, 'fecha')
  const span = td && buscar(td, (el) => el.tagName === 'span' && atributo(el, 'data-sort') !== null)
  if (!span) return { fechaHoraISO: null, lugar: null }
  const m = RE_FECHA_UTC.exec(atributo(span, 'data-sort')!)
  // Sin programar, Clupik pone «9999-99-99 99:99:99»: no es una fecha.
  const instante = m ? new Date(`${m[1]}T${m[2]}:${m[3]}:00Z`) : null
  const lugarEl = buscar(span, porEtiquetaYClase('span', 'ellipsis'))
  return {
    fechaHoraISO: instante && !Number.isNaN(instante.getTime()) ? instante.toISOString() : null,
    lugar: (lugarEl && texto(lugarEl)) || null,
  }
}

/** «Jornada 1 07/02/26» (una jornada) o «Jornada 1 (07/02/26)» (todas las jornadas) → número y fecha de la jornada. */
function leerJornada(h2: Elemento): { jornada: string; fecha: string | null } | null {
  const contenido = texto(h2)
  const numero = RE_JORNADA.exec(contenido)?.[1]
  if (!numero) return null
  const f = RE_FECHA_JORNADA.exec(contenido)
  return { jornada: numero, fecha: f ? `20${f[3]}-${f[2]}-${f[1]}` : null }
}

/**
 * Partidos de la página de calendario de un grupo (`/calendar/<grupo>/all`):
 * cada tabla va tras el título de su jornada. Las filas sin enlace a un
 * partido y con un solo equipo son las de «descansa» y se descartan.
 */
export function leerCalendarioClupik(html: string): PartidoClupik[] {
  const documento = parse(html)
  const partidos: PartidoClupik[] = []
  let jornada: { jornada: string; fecha: string | null } | null = null

  for (const el of buscarTodos(documento, (e) => e.tagName === 'h2' || e.tagName === 'tr')) {
    if (el.tagName === 'h2') {
      jornada = leerJornada(el) ?? jornada
      continue
    }
    if (!celda(el, 'equipo')) continue
    const enlace = buscar(celda(el, 'equipo')!, (e) => e.tagName === 'a' && RE_PARTIDO.test(rutaDe(atributo(e, 'href')) ?? ''))
    const equipos = equiposDeFila(el)
    // «X descansa»: un solo equipo, con o sin enlace «Ver» según el grupo.
    const descansa = equipos.length === 1 && /\bdescansa\b/i.test(texto(celda(el, 'equipo')!))
    if (descansa || (!enlace && equipos.length <= 1)) continue
    if (!enlace) fallo('partido sin enlace')
    if (equipos.length !== 2 || equipos.some((e) => !e.nombre)) fallo('partido sin sus dos equipos')

    const { fechaHoraISO, lugar } = fechaDeFila(el)
    partidos.push({
      externalId: RE_PARTIDO.exec(rutaDe(atributo(enlace, 'href'))!)![1],
      jornada: jornada?.jornada ?? null,
      fechaHoraISO,
      fechaJornada: jornada?.fecha ?? null,
      lugar,
      local: equipos[0],
      visitante: equipos[1],
      ...resultadoDeFila(el),
    })
  }

  return partidos
}

/** Filas de la página de clasificación de un grupo (`/ranking/<grupo>`): todos los equipos, aunque no se haya jugado. */
export function leerClasificacionClupik(html: string): FilaClasificacionClupik[] {
  return filasDeTabla(parse(html))
    .filter((fila) => celda(fila, 'nombre'))
    .map((fila) => {
      const enlace = buscar(fila, (e) => e.tagName === 'a' && RE_EQUIPO.test(rutaDe(atributo(e, 'href')) ?? ''))
      const tdNombre = celda(fila, 'nombre')!
      const img = buscar(tdNombre, porEtiquetaYClase('img'))
      const nombre = textoPropio(tdNombre) || (img && atributo(img, 'alt')?.trim()) || ''
      if (!enlace) fallo('equipo de la clasificación sin enlace')
      if (!nombre) fallo('equipo de la clasificación sin nombre')
      return {
        equipoId: RE_EQUIPO.exec(rutaDe(atributo(enlace, 'href'))!)![1],
        nombre,
        escudo: escudoDe(img),
        posicion: enteroDeCelda(fila, 'posicion'),
        puntos: enteroDeCelda(fila, 'puntos'),
        jugados: enteroDeCelda(fila, 'partidos-jugados'),
        ganados: enteroDeCelda(fila, 'partidos-ganados'),
        perdidos: enteroDeCelda(fila, 'partidos-perdidos'),
        setsFavor: enteroDeCelda(fila, 'valor'),
        setsContra: enteroDeCelda(fila, 'contravalor'),
        puntosFavor: enteroDeCelda(fila, 'puntos-a-favor'),
      }
    })
}

/** Qué página de un grupo es un HTML guardado, por su dirección (`<link rel="canonical">` u `og:url`). */
export type PaginaGrupoClupik = {
  tipo: 'calendario' | 'clasificacion'
  torneo: string
  /** `null` en la clasificación del primer grupo, cuya dirección no lo lleva. */
  grupo: string | null
  /** Calendario con todas las jornadas (`/all`), no solo la vigente. */
  todasLasJornadas: boolean
}

/** `null` si no es una página de calendario o clasificación de Clupik. */
export function identificarPaginaClupik(html: string): PaginaGrupoClupik | null {
  const documento = parse(html)
  const cabecera = buscar(documento, porEtiquetaYClase('head'))
  if (!cabecera) return null
  const canonica = buscar(cabecera, (el) => el.tagName === 'link' && atributo(el, 'rel') === 'canonical')
  const ogUrl = buscar(cabecera, (el) => el.tagName === 'meta' && atributo(el, 'property') === 'og:url')
  const ruta = rutaDe((canonica && atributo(canonica, 'href')) ?? (ogUrl && atributo(ogUrl, 'content')))
  const m = ruta ? RE_PAGINA_GRUPO.exec(ruta) : null
  if (!m) return null
  return { tipo: m[2] === 'ranking' ? 'clasificacion' : 'calendario', torneo: m[1], grupo: m[3] ?? null, todasLasJornadas: !!m[4] }
}

/** La página del reto anti-bots («Comprobando tu navegador»), si es lo que se ha guardado en vez de la del grupo. */
export function esPaginaDeRetoClupik(html: string): boolean {
  return /comprobando tu navegador/i.test(texto(parse(html)))
}

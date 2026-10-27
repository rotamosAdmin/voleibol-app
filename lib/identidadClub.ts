// Datos institucionales del club editables en Ajustes › Identidad (feature
// #672, épica #669). Validación y normalización puras, compartidas por el
// formulario (aviso inmediato junto al campo) y la Server Action
// guardarIdentidadClub() — la única validación que cuenta, porque el cliente
// puede llamarla saltándose el formulario (mismo criterio que el bugfix
// #652). Sin dependencias de servidor: acaba en el bundle del navegador.


export type DatosIdentidadClub = {
  nombre: string
  nombreCorto: string
  /** Nombre con el que se instala la app en el móvil; `null` = el nombre corto (feature #1020). */
  nombreApp: string | null
  subtitulo: string | null
  ciudad: string | null
  emailContacto: string | null
  telefono: string | null
  web: string | null
  descripcion: string | null
  cif: string | null
  numeroRegistro: string | null
  /** `YYYY-MM-DD`. */
  fechaConstitucion: string | null
  redInstagram: string | null
  redX: string | null
  redFacebook: string | null
  redYoutube: string | null
}

export type CampoIdentidadClub = keyof DatosIdentidadClub

export type RedSocial = 'redInstagram' | 'redX' | 'redFacebook' | 'redYoutube'

/** Longitud máxima de cada campo de texto (la descripción, un párrafo). */
export const LONGITUD_MAXIMA: Record<Exclude<CampoIdentidadClub, 'fechaConstitucion'>, number> = {
  nombre: 120,
  nombreCorto: 40,
  nombreApp: 30,
  subtitulo: 80,
  ciudad: 80,
  emailContacto: 254,
  telefono: 30,
  web: 200,
  descripcion: 600,
  cif: 20,
  numeroRegistro: 40,
  redInstagram: 30,
  redX: 15,
  redFacebook: 50,
  redYoutube: 100,
}

/** Lo que se admite al escribir una red: la URL completa del perfil. */
export const LONGITUD_MAXIMA_ENLACE_RED = 200

export const CAMPOS_OBLIGATORIOS: readonly CampoIdentidadClub[] = ['nombre', 'nombreCorto']

/** Los 16 campos, en el orden del formulario. */
export const CAMPOS_IDENTIDAD: readonly CampoIdentidadClub[] = [
  'nombre',
  'nombreCorto',
  'nombreApp',
  'subtitulo',
  'ciudad',
  'emailContacto',
  'telefono',
  'web',
  'descripcion',
  'cif',
  'numeroRegistro',
  'fechaConstitucion',
  'redInstagram',
  'redX',
  'redFacebook',
  'redYoutube',
]

/** Etiqueta de cada campo: la del formulario de edición y la del resumen de una importación (issue #725). */
export const ETIQUETA_CAMPO_IDENTIDAD: Record<CampoIdentidadClub, string> = {
  nombre: 'Nombre oficial',
  nombreCorto: 'Nombre corto',
  nombreApp: 'Nombre de la aplicación',
  subtitulo: 'Subtítulo',
  ciudad: 'Ciudad',
  emailContacto: 'Email de contacto',
  telefono: 'Teléfono',
  web: 'Web',
  descripcion: 'Descripción',
  cif: 'CIF',
  numeroRegistro: 'Nº de registro',
  fechaConstitucion: 'Fecha de constitución',
  redInstagram: 'Instagram',
  redX: 'X',
  redFacebook: 'Facebook',
  redYoutube: 'YouTube',
}

/** Dominio de cada red, para aceptar también la URL completa del perfil. */
const DOMINIO_RED: Record<RedSocial, RegExp> = {
  redInstagram: /^(?:www\.)?instagram\.com$/,
  redX: /^(?:www\.)?(?:x|twitter)\.com$/,
  redFacebook: /^(?:www\.|m\.)?(?:facebook|fb)\.com$/,
  redYoutube: /^(?:www\.|m\.)?youtube\.com$/,
}

const URL_PERFIL: Record<RedSocial, (usuario: string) => string> = {
  redInstagram: (u) => `https://www.instagram.com/${u}`,
  redX: (u) => `https://x.com/${u}`,
  redFacebook: (u) => `https://www.facebook.com/${u}`,
  redYoutube: (u) => `https://www.youtube.com/@${u}`,
}

/** Prefijo con el que se muestra cada red (mockup: `@cvillalba`, `/cvillalba`). */
export const PREFIJO_RED: Record<RedSocial, string> = {
  redInstagram: '@',
  redX: '@',
  redFacebook: '/',
  redYoutube: '/',
}

export function urlPerfilRed(red: RedSocial, usuario: string): string {
  return URL_PERFIL[red](usuario)
}

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Misma comprobación que el email de contacto; la usa también el instalador de club (feature #786). */
export function esEmailValido(email: string): boolean {
  return RE_EMAIL.test(email)
}
const RE_USUARIO_RED = /^[A-Za-z0-9._-]+$/
// Dígitos, espacios, guiones, puntos, paréntesis y un `+` inicial: el
// teléfono se guarda tal cual lo escribe el admin (solo se compactan los
// espacios), sin reformatear un número legítimo.
const RE_TELEFONO = /^\+?[0-9][0-9 ().-]*[0-9]$/

/** Misma comprobación que el teléfono del club; la usan también los patrocinadores (feature #812). */
export function esTelefonoValido(telefono: string): boolean {
  return RE_TELEFONO.test(telefono)
}

/** Texto recortado con los espacios internos compactados, o `null` si queda vacío. */
function texto(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  const limpio = valor.trim().replace(/[ \t]+/g, ' ')
  return limpio === '' ? null : limpio
}

/** Como `texto`, pero conservando los saltos de línea (la descripción). */
function parrafo(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  const limpio = valor
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((linea) => linea.trim().replace(/[ \t]+/g, ' '))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return limpio === '' ? null : limpio
}

/** Añade `https://` si falta (también los patrocinadores, feature #812). */
export function normalizarWeb(valor: string): string {
  return /^https?:\/\//i.test(valor) ? valor : `https://${valor}`
}

/**
 * Usuario de una red social a partir de lo que escriba el admin: `@usuario`,
 * `usuario` o la URL completa del perfil (`https://instagram.com/usuario/`).
 * `null` si no se reconoce como perfil de esa red.
 */
export function usuarioDeRed(red: RedSocial, valor: string): string | null {
  let candidato = valor.trim()
  if (/^(?:https?:\/\/)?[^\s/]+\.[a-z]{2,}\//i.test(candidato)) {
    let url: URL
    try {
      url = new URL(/^https?:\/\//i.test(candidato) ? candidato : `https://${candidato}`)
    } catch {
      return null
    }
    if (!DOMINIO_RED[red].test(url.hostname.toLowerCase())) return null
    candidato = url.pathname.split('/').filter(Boolean)[0] ?? ''
  }
  candidato = candidato.replace(/^[@/]+/, '')
  return RE_USUARIO_RED.test(candidato) ? candidato : null
}

export type ResultadoValidacionIdentidad =
  | { ok: true; datos: DatosIdentidadClub }
  | { ok: false; errores: Partial<Record<CampoIdentidadClub, string>> }

/**
 * Valida y normaliza los datos de Identidad. Solo lee los campos conocidos:
 * cualquier otra clave de la entrada (p. ej. un `escudo_url` o un `id` en un
 * payload manipulado) se ignora (#679). `hoyISO`: hoy en la zona del club,
 * para rechazar una fecha de constitución futura.
 */
export function validarIdentidadClub(entrada: unknown, hoyISO: string): ResultadoValidacionIdentidad {
  const origen = (typeof entrada === 'object' && entrada !== null ? entrada : {}) as Record<string, unknown>
  const errores: Partial<Record<CampoIdentidadClub, string>> = {}
  const datos = {} as DatosIdentidadClub

  for (const campo of CAMPOS_IDENTIDAD) {
    if (campo === 'fechaConstitucion') {
      const valor = texto(origen[campo])
      if (valor && !esFechaValida(valor)) errores[campo] = 'Fecha no válida.'
      else if (valor && valor > hoyISO) errores[campo] = 'La fecha no puede ser futura.'
      datos[campo] = valor
      continue
    }
    const valor = campo === 'descripcion' ? parrafo(origen[campo]) : texto(origen[campo])
    datos[campo] = valor as never
    if (valor === null) {
      if (CAMPOS_OBLIGATORIOS.includes(campo)) errores[campo] = 'Este campo es obligatorio.'
      continue
    }
    // Las redes admiten la URL completa del perfil: su límite se comprueba
    // después, sobre el usuario extraído.
    const maximo = campo.startsWith('red') ? LONGITUD_MAXIMA_ENLACE_RED : LONGITUD_MAXIMA[campo]
    if (valor.length > maximo) errores[campo] = `Máximo ${maximo} caracteres.`
  }

  if (datos.emailContacto) {
    datos.emailContacto = datos.emailContacto.toLowerCase()
    if (!esEmailValido(datos.emailContacto)) errores.emailContacto ??= 'Email no válido.'
  }
  if (datos.telefono && !RE_TELEFONO.test(datos.telefono)) {
    errores.telefono ??= 'Teléfono no válido: solo números, espacios, guiones y un + inicial.'
  }
  if (datos.web) {
    datos.web = normalizarWeb(datos.web)
    if (!esUrlWeb(datos.web)) errores.web ??= 'Dirección web no válida.'
  }
  if (datos.cif) datos.cif = datos.cif.toUpperCase()
  for (const red of ['redInstagram', 'redX', 'redFacebook', 'redYoutube'] as const) {
    const valor = datos[red]
    if (!valor) continue
    const usuario = usuarioDeRed(red, valor)
    if (usuario === null) errores[red] ??= 'Usuario o enlace no válido para esta red.'
    else if (usuario.length > LONGITUD_MAXIMA[red]) errores[red] ??= `Máximo ${LONGITUD_MAXIMA[red]} caracteres.`
    else datos[red] = usuario
  }

  return Object.keys(errores).length > 0 ? { ok: false, errores } : { ok: true, datos }
}

function esFechaValida(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false
  const fecha = new Date(`${valor}T00:00:00Z`)
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor
}

export function esUrlWeb(valor: string): boolean {
  try {
    const url = new URL(valor)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.includes('.')
  } catch {
    return false
  }
}

/** La web sin protocolo ni barra final, como la muestra el mockup (`www.cvillalba.es`). */
export function webVisible(web: string): string {
  return web.replace(/^https?:\/\//i, '').replace(/\/$/, '')
}

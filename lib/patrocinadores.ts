// Patrocinadores del club (feature #812, Ajustes › Patrocinadores).
// Validación y normalización puras, compartidas por el formulario
// (`ModalPatrocinador`, aviso inmediato junto al campo) y las Server Actions
// de app/admin/ajustes/patrocinadores/actions.ts — la única validación que
// cuenta (mismo criterio que lib/identidadClub.ts). Sin dependencias de
// servidor: acaba en el bundle del navegador.

import { esTelefonoValido, esUrlWeb, normalizarWeb } from './identidadClub'
import { esEmailValido } from './validacionEmail'

/** Adónde lleva pulsar el logotipo. */
export type DestinoLogo = 'web' | 'ninguno'

/** Qué abre el enlace de contacto: la web, `mailto:` o `tel:`. */
export type AccionContacto = 'web' | 'email' | 'telefono' | 'ninguna'

export type DatosPatrocinador = {
  nombre: string
  /** Siempre con protocolo (`https://…`). */
  web: string
  descripcion: string | null
  direccion: string | null
  personaContacto: string | null
  email: string | null
  telefono: string | null
  destinoLogo: DestinoLogo
  accionContacto: AccionContacto
}

export type Patrocinador = DatosPatrocinador & {
  id: string
  logoUrl: string
  activo: boolean
  orden: number
}

export type CampoPatrocinador = keyof DatosPatrocinador

/** Campos de texto, en el orden del formulario. */
export const CAMPOS_TEXTO_PATROCINADOR = [
  'nombre',
  'descripcion',
  'web',
  'direccion',
  'personaContacto',
  'email',
  'telefono',
] as const satisfies readonly CampoPatrocinador[]

export type CampoTextoPatrocinador = (typeof CAMPOS_TEXTO_PATROCINADOR)[number]

/** Obligatorios además del logotipo (que se comprueba aparte: es un archivo). */
export const CAMPOS_OBLIGATORIOS_PATROCINADOR: readonly CampoPatrocinador[] = ['nombre', 'web']

export const LONGITUD_MAXIMA_PATROCINADOR: Record<CampoTextoPatrocinador, number> = {
  nombre: 80,
  descripcion: 120,
  web: 200,
  direccion: 120,
  personaContacto: 80,
  email: 254,
  telefono: 30,
}

export const ETIQUETA_CAMPO_PATROCINADOR: Record<CampoPatrocinador, string> = {
  nombre: 'Nombre',
  descripcion: 'Descripción',
  web: 'Web',
  direccion: 'Dirección',
  personaContacto: 'Persona de contacto',
  email: 'Email',
  telefono: 'Teléfono',
  destinoLogo: 'Al pulsar el logotipo',
  accionContacto: 'Acción de contacto',
}

export const OPCIONES_DESTINO_LOGO: { valor: DestinoLogo; etiqueta: string }[] = [
  { valor: 'web', etiqueta: 'Abrir la web' },
  { valor: 'ninguno', etiqueta: 'Nada' },
]

export const OPCIONES_ACCION_CONTACTO: { valor: AccionContacto; etiqueta: string }[] = [
  { valor: 'web', etiqueta: 'Abrir la web' },
  { valor: 'email', etiqueta: 'Escribir un email' },
  { valor: 'telefono', etiqueta: 'Llamar por teléfono' },
  { valor: 'ninguna', etiqueta: 'Ninguna' },
]

/** Texto recortado con los espacios internos compactados, o `null` si queda vacío. */
function texto(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  const limpio = valor.trim().replace(/\s+/g, ' ')
  return limpio === '' ? null : limpio
}

export type ResultadoValidacionPatrocinador =
  | { ok: true; datos: DatosPatrocinador }
  | { ok: false; errores: Partial<Record<CampoPatrocinador, string>> }

/**
 * Valida y normaliza los datos de un patrocinador. Solo lee los campos
 * conocidos: cualquier otra clave (un `logoUrl`, un `orden` o un `id` en un
 * payload manipulado) se ignora. La acción de contacto debe apuntar a un
 * dato rellenado (la base de datos lo exige también).
 */
export function validarPatrocinador(entrada: unknown): ResultadoValidacionPatrocinador {
  const origen = (typeof entrada === 'object' && entrada !== null ? entrada : {}) as Record<string, unknown>
  const errores: Partial<Record<CampoPatrocinador, string>> = {}
  const valores = {} as Record<CampoTextoPatrocinador, string | null>

  for (const campo of CAMPOS_TEXTO_PATROCINADOR) {
    const valor = texto(origen[campo])
    valores[campo] = valor
    if (valor === null) {
      if (CAMPOS_OBLIGATORIOS_PATROCINADOR.includes(campo)) errores[campo] = 'Este campo es obligatorio.'
      continue
    }
    const maximo = LONGITUD_MAXIMA_PATROCINADOR[campo]
    if (valor.length > maximo) errores[campo] = `Máximo ${maximo} caracteres.`
  }

  if (valores.web) {
    valores.web = normalizarWeb(valores.web)
    if (!esUrlWeb(valores.web)) errores.web ??= 'Dirección web no válida.'
  }
  if (valores.email) {
    valores.email = valores.email.toLowerCase()
    if (!esEmailValido(valores.email)) errores.email ??= 'Email no válido.'
  }
  if (valores.telefono && !esTelefonoValido(valores.telefono)) {
    errores.telefono ??= 'Teléfono no válido: solo números, espacios, guiones y un + inicial.'
  }

  const destinoLogo = OPCIONES_DESTINO_LOGO.some((o) => o.valor === origen.destinoLogo)
    ? (origen.destinoLogo as DestinoLogo)
    : null
  if (!destinoLogo) errores.destinoLogo = 'Elige una opción.'

  const accionContacto = OPCIONES_ACCION_CONTACTO.some((o) => o.valor === origen.accionContacto)
    ? (origen.accionContacto as AccionContacto)
    : null
  if (!accionContacto) errores.accionContacto = 'Elige una opción.'
  else if (accionContacto === 'email' && !valores.email) {
    errores.accionContacto = 'Para escribir un email, rellena el email.'
  } else if (accionContacto === 'telefono' && !valores.telefono) {
    errores.accionContacto = 'Para llamar, rellena el teléfono.'
  }

  if (Object.keys(errores).length > 0) return { ok: false, errores }
  return {
    ok: true,
    datos: {
      nombre: valores.nombre!,
      web: valores.web!,
      descripcion: valores.descripcion,
      direccion: valores.direccion,
      personaContacto: valores.personaContacto,
      email: valores.email,
      telefono: valores.telefono,
      destinoLogo: destinoLogo!,
      accionContacto: accionContacto!,
    },
  }
}

/** Lo que necesita un punto de visualización para pintar un logotipo (#813-#815). */
export type PatrocinadorVisible = Pick<Patrocinador, 'id' | 'nombre' | 'logoUrl' | 'web' | 'destinoLogo'>

/**
 * Lo que necesita la modal de la cabecera para pintar un patrocinador con su
 * contacto (feature #814): todo menos el estado y el orden.
 */
export type PatrocinadorContacto = Omit<Patrocinador, 'activo' | 'orden'>

/**
 * Reparte los patrocinadores, en su orden, en grupos de `tamano` (el último
 * puede quedar incompleto): cada grupo es una «página» del carrusel de
 * `CarruselPatrocinadores` (feature #813). `tamano` menor que 1 cuenta como 1.
 */
export function agruparPatrocinadores<T>(lista: readonly T[], tamano: number): T[][] {
  const n = Math.max(1, Math.floor(tamano))
  const grupos: T[][] = []
  for (let i = 0; i < lista.length; i += n) grupos.push(lista.slice(i, i + n))
  return grupos
}

/**
 * Copia de la lista en un orden aleatorio (Fisher-Yates), para «Orden
 * aleatorio» de Ajustes › Patrocinadores (feature #819). `aleatorio`
 * devuelve un número en [0, 1); los tests lo fijan.
 */
export function barajarPatrocinadores<T>(lista: readonly T[], aleatorio: () => number = Math.random): T[] {
  const copia = [...lista]
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1))
    ;[copia[i], copia[j]] = [copia[j], copia[i]]
  }
  return copia
}

/**
 * Enlace de la acción de contacto (`mailto:`, `tel:` o la web), o `null`
 * con «Ninguna». Lo usarán los puntos de visualización (#813-#815).
 */
export function enlaceContactoPatrocinador(
  patrocinador: Pick<DatosPatrocinador, 'accionContacto' | 'web' | 'email' | 'telefono'>
): string | null {
  switch (patrocinador.accionContacto) {
    case 'web':
      return patrocinador.web
    case 'email':
      return patrocinador.email ? `mailto:${patrocinador.email}` : null
    case 'telefono':
      return patrocinador.telefono ? `tel:${patrocinador.telefono.replace(/[^\d+]/g, '')}` : null
    default:
      return null
  }
}

import type { CampoConfiguracionOrganizador } from '@/lib/competiciones/proveedores/CompetitionProvider'

/**
 * Organizadores de una temporada (feature #750, `temporada_organizadores`):
 * tipos y validación compartidos por el bloque «Organizadores» de Temporadas
 * (cliente) y las Server Actions de alta/edición (servidor). Sin
 * dependencias de servidor: los campos de cada organizador los resuelve el
 * servidor desde su adaptador (`camposConfiguracionDelAdaptador`) y llegan
 * aquí ya como datos.
 */

/** `entero` se guarda como texto; `listaEnteros`, como array de textos. */
export type ValorConfiguracion = string | string[]

export type ConfiguracionOrganizador = Record<string, ValorConfiguracion>

/** Un proveedor activo de `proveedores_competicion`, con los campos que pide su adaptador. */
export type OrganizadorCatalogo = {
  proveedorId: string
  code: string
  nombre: string
  descripcion: string | null
  /** Feature #762: logo que declara su adaptador (`public/organizadores/`); `null` = icono genérico. */
  escudoUrl: string | null
  campos: CampoConfiguracionOrganizador[]
  /** Feature #860: el organizador permite consultar el acta de sus partidos (`proveedores_competicion.ofrece_acta`). */
  ofreceActa: boolean
  /** Feature #860: su adaptador sabe obtener actas; sin esto `ofreceActa` no se puede activar. */
  admiteActa: boolean
}

/** Organizador habilitado en una temporada, con los datos del club para él. */
export type OrganizadorSeleccionado = {
  proveedorId: string
  configuracion: ConfiguracionOrganizador
}

/** Lo que el formulario edita: un texto por campo. */
export type TextosConfiguracion = Record<string, string>

export type ErroresConfiguracion = Record<string, string>

const SOLO_DIGITOS = /^\d+$/

export function textosDeConfiguracion(
  campos: CampoConfiguracionOrganizador[],
  configuracion: ConfiguracionOrganizador
): TextosConfiguracion {
  const textos: TextosConfiguracion = {}
  for (const campo of campos) {
    const valor = configuracion[campo.clave]
    textos[campo.clave] = Array.isArray(valor) ? valor.join(', ') : (valor ?? '')
  }
  return textos
}

/**
 * Valida y normaliza los textos del formulario según los campos del
 * adaptador: obligatorios, solo dígitos y listas separadas por comas (sin
 * vacíos ni repetidos). Solo guarda las claves declaradas; un campo opcional
 * vacío no se guarda.
 */
export function validarConfiguracionOrganizador(
  campos: CampoConfiguracionOrganizador[],
  textos: TextosConfiguracion
): { errores: ErroresConfiguracion; configuracion: ConfiguracionOrganizador } {
  const errores: ErroresConfiguracion = {}
  const configuracion: ConfiguracionOrganizador = {}

  for (const campo of campos) {
    const texto = (textos[campo.clave] ?? '').trim()

    if (campo.tipo === 'listaEnteros') {
      const valores = [...new Set(texto.split(',').map((v) => v.trim()).filter(Boolean))]
      if (valores.length === 0) {
        if (campo.obligatorio) errores[campo.clave] = `Indica ${campo.etiqueta.toLowerCase()}.`
      } else if (valores.some((v) => !SOLO_DIGITOS.test(v))) {
        errores[campo.clave] = 'Solo números, separados por comas.'
      } else {
        configuracion[campo.clave] = valores
      }
      continue
    }

    if (!texto) {
      if (campo.obligatorio) errores[campo.clave] = `Indica ${campo.etiqueta.toLowerCase()}.`
    } else if (!SOLO_DIGITOS.test(texto)) {
      errores[campo.clave] = 'Solo números.'
    } else {
      configuracion[campo.clave] = texto
    }
  }

  return { errores, configuracion }
}

/** Si al organizador habilitado le falta algún dato obligatorio (p. ej. los que habilitó la migración de la #750). */
export function faltanDatosOrganizador(
  campos: CampoConfiguracionOrganizador[],
  configuracion: ConfiguracionOrganizador
): boolean {
  return Object.keys(validarConfiguracionOrganizador(campos, textosDeConfiguracion(campos, configuracion)).errores).length > 0
}

/** "Id del club en FMVB: 21 · Ids de grupo: 226, 87" — solo los campos con valor. */
export function resumenConfiguracionOrganizador(
  campos: CampoConfiguracionOrganizador[],
  configuracion: ConfiguracionOrganizador
): string {
  const textos = textosDeConfiguracion(campos, configuracion)
  return campos
    .filter((campo) => textos[campo.clave])
    .map((campo) => `${campo.etiqueta}: ${textos[campo.clave]}`)
    .join(' · ')
}

/** Misma configuración (claves y valores), sin importar el orden de las claves. */
export function mismaConfiguracion(a: ConfiguracionOrganizador, b: ConfiguracionOrganizador): boolean {
  const claves = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const clave of claves) {
    const va = a[clave]
    const vb = b[clave]
    if (Array.isArray(va) || Array.isArray(vb)) {
      if (!Array.isArray(va) || !Array.isArray(vb) || va.length !== vb.length || va.some((v, i) => v !== vb[i])) return false
    } else if (va !== vb) {
      return false
    }
  }
  return true
}

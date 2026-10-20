// Importación de la configuración portable del club (issue #725, Ajustes ›
// Identidad): interpreta el JSON de "Exportar configuración" (feature #677,
// lib/configuracionPortable.ts) con las mismas validaciones que el guardado
// manual de cada pestaña y resume lo que cambiaría. Sin base de datos ni
// `sharp`: la recodificación de las imágenes y el guardado son de
// app/api/club/importar-configuracion/route.ts. Formato y reglas en
// docs/ARCHITECTURE.md §"Exportación de configuración portable".

import { FORMATO_CONFIGURACION, VERSION_ESQUEMA_CONFIGURACION, type DatosConfiguracionGuardada } from './configuracionPortable'
import { CAMPOS_IDENTIDAD, ETIQUETA_CAMPO_IDENTIDAD, validarIdentidadClub, type DatosIdentidadClub } from './identidadClub'
import {
  DEFINICION_ROLES,
  PALETA_POR_DEFECTO,
  ROLES_PALETA,
  esPaletaPorDefecto,
  validarPaleta,
  type PaletaClub,
  type RolPaleta,
} from './paletaClub'
import { validarDuracionEntrenamiento } from './duracionEntrenamiento'
import { esZonaHorariaValida } from './zonaHoraria'
import { avisoNombreCortoNoEncaja } from './partirNombreClub'
import { CONFIGURACION_IMAGEN, type TipoImagenClub } from './formatoImagenClub'

/** Tamaño máximo del fichero: dos imágenes en base64 (+33 %) y los datos, con margen. */
export const TAMANO_MAXIMO_FICHERO_CONFIGURACION_MB = 4

/**
 * Tamaño máximo de cada imagen incrustada, ya decodificada. La exportación
 * las deja en el lado máximo de su tipo (escudo PNG 512 px, login JPEG
 * 1600 px), que pueden pasar de los 450 KB del formulario.
 */
export const TAMANO_MAXIMO_IMAGEN_IMPORTADA_KB = 1536

/**
 * Qué hacer con cada imagen: sustituirla por la del fichero (aún sin
 * recodificar) o conservar la actual — también si en el fichero viene
 * `null` (el club de origen no tenía) o `incluida: false` (decisión de
 * alcance de la #725).
 */
export type ImagenImportada = { accion: 'sustituir'; contenido: Buffer } | { accion: 'conservar' }

export type ConfiguracionImportada = {
  identidad: DatosIdentidadClub
  /** `null` = la paleta por defecto (se guarda así, como "Restaurar"). */
  paleta: PaletaClub | null
  duracionEntrenamientoMinutos: number
  /** `null`: el fichero no la trae (exportado antes de la #720) y se conserva la actual. */
  zonaHoraria: string | null
  imagenes: Record<TipoImagenClub, ImagenImportada>
}

export type ResultadoInterpretarConfiguracion =
  | { ok: true; configuracion: ConfiguracionImportada; avisos: string[] }
  | { ok: false; errores: string[] }

export const ERROR_FORMATO_CONFIGURACION =
  'El archivo no es una configuración exportada desde Ajustes › Identidad › "Exportar configuración".'

const RE_DATA_URI = /^data:(image\/png|image\/jpeg);base64,([A-Za-z0-9+/]+={0,2})$/

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor)
}

function interpretarImagen(
  valor: unknown,
  tipo: TipoImagenClub,
  errores: string[],
  avisos: string[]
): ImagenImportada {
  const etiqueta = CONFIGURACION_IMAGEN[tipo].etiqueta
  if (valor === null) return { accion: 'conservar' }
  if (!esObjeto(valor) || typeof valor.incluida !== 'boolean') {
    errores.push(`${etiqueta}: el formato de la imagen no es válido.`)
    return { accion: 'conservar' }
  }
  if (!valor.incluida) {
    avisos.push(`${etiqueta}: no viene en el archivo. Se conserva la actual; cárgala por separado en Ajustes › Identidad.`)
    return { accion: 'conservar' }
  }
  const coincidencia = typeof valor.datos === 'string' ? RE_DATA_URI.exec(valor.datos) : null
  if (!coincidencia) {
    errores.push(`${etiqueta}: la imagen incrustada no es válida.`)
    return { accion: 'conservar' }
  }
  const contenido = Buffer.from(coincidencia[2], 'base64')
  if (contenido.length > TAMANO_MAXIMO_IMAGEN_IMPORTADA_KB * 1024) {
    errores.push(`${etiqueta}: la imagen supera el máximo de ${TAMANO_MAXIMO_IMAGEN_IMPORTADA_KB} KB.`)
    return { accion: 'conservar' }
  }
  return { accion: 'sustituir', contenido }
}

/**
 * Interpreta el JSON ya parseado. Todo o nada: con cualquier error se
 * rechaza el fichero entero. Solo lee las claves que conoce (el resto se
 * ignora) y valida cada valor con la misma función que su pestaña:
 * validarIdentidadClub(), validarPaleta() y validarDuracionEntrenamiento().
 * Las imágenes solo se decodifican: su contenido real lo comprueba
 * procesarImagenClub() en el servidor. `hoyISO`: hoy en la zona del club
 * (fecha de constitución no futura).
 */
export function interpretarConfiguracionPortable(entrada: unknown, hoyISO: string): ResultadoInterpretarConfiguracion {
  if (!esObjeto(entrada) || entrada.formato !== FORMATO_CONFIGURACION) {
    return { ok: false, errores: [ERROR_FORMATO_CONFIGURACION] }
  }
  const version = entrada.versionEsquema
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, errores: [ERROR_FORMATO_CONFIGURACION] }
  }
  if (version > VERSION_ESQUEMA_CONFIGURACION) {
    return {
      ok: false,
      errores: [
        `El archivo es de una versión más nueva de la aplicación (esquema ${version}); esta admite hasta el ${VERSION_ESQUEMA_CONFIGURACION}. Actualiza la aplicación antes de importarlo.`,
      ],
    }
  }

  const errores: string[] = []
  const avisos: string[] = []

  let identidad = {} as DatosIdentidadClub
  if (!esObjeto(entrada.identidad)) {
    errores.push('Falta la identidad del club.')
  } else {
    const validacion = validarIdentidadClub(entrada.identidad, hoyISO)
    if (validacion.ok) {
      identidad = validacion.datos
      const aviso = avisoNombreCortoNoEncaja(identidad.nombre, identidad.nombreCorto)
      if (aviso) avisos.push(`Nombre corto: ${aviso}`)
    } else {
      for (const campo of CAMPOS_IDENTIDAD) {
        const error = validacion.errores[campo]
        if (error) errores.push(`Identidad › ${ETIQUETA_CAMPO_IDENTIDAD[campo]}: ${error}`)
      }
    }
  }

  let paleta: PaletaClub | null = null
  if (!esObjeto(entrada.apariencia) || !('paleta' in entrada.apariencia)) {
    errores.push('Falta la apariencia (paleta de colores).')
  } else if (entrada.apariencia.paleta !== null) {
    const validacion = validarPaleta(entrada.apariencia.paleta)
    if (validacion.ok) paleta = esPaletaPorDefecto(validacion.paleta) ? null : validacion.paleta
    else {
      for (const rol of ROLES_PALETA) {
        const error = validacion.errores[rol]
        if (error) errores.push(`Apariencia › ${DEFINICION_ROLES[rol].etiqueta}: ${error}`)
      }
    }
  }

  let duracionEntrenamientoMinutos = 0
  let zonaHoraria: string | null = null
  if (!esObjeto(entrada.general)) {
    errores.push('Faltan los ajustes generales.')
  } else {
    const validacion = validarDuracionEntrenamiento(entrada.general.duracionEntrenamientoMinutos)
    if (validacion.ok) duracionEntrenamientoMinutos = validacion.minutos
    else errores.push(`General › Duración por defecto de entrenamiento: ${validacion.error}`)
    const zona = entrada.general.zonaHoraria
    if (typeof zona === 'string' && esZonaHorariaValida(zona)) zonaHoraria = zona
    else if (zona !== undefined) errores.push('General › Zona horaria: no es una zona horaria válida.')
  }

  let imagenes: Record<TipoImagenClub, ImagenImportada> = { escudo: { accion: 'conservar' }, login: { accion: 'conservar' } }
  if (!esObjeto(entrada.imagenes)) {
    errores.push('Faltan las imágenes (escudo e imagen del login).')
  } else {
    imagenes = {
      escudo: interpretarImagen(entrada.imagenes.escudo ?? null, 'escudo', errores, avisos),
      login: interpretarImagen(entrada.imagenes.login ?? null, 'login', errores, avisos),
    }
  }

  if (errores.length > 0) return { ok: false, errores }
  return { ok: true, configuracion: { identidad, paleta, duracionEntrenamientoMinutos, zonaHoraria, imagenes }, avisos }
}

export type CambioConfiguracion = {
  seccion: 'Identidad' | 'Apariencia' | 'General' | 'Imágenes'
  campo: string
  /** `null` = vacío. */
  antes: string | null
  despues: string | null
}

/**
 * Lo que cambiaría al aplicar la configuración sobre la guardada, campo a
 * campo (lo que no cambia no aparece). Las imágenes que se sustituyen
 * aparecen siempre: no se compara su contenido.
 */
export function resumirCambiosConfiguracion(
  actual: DatosConfiguracionGuardada,
  importada: ConfiguracionImportada
): CambioConfiguracion[] {
  const cambios: CambioConfiguracion[] = []

  for (const campo of CAMPOS_IDENTIDAD) {
    const antes = actual.identidad[campo]
    const despues = importada.identidad[campo]
    if ((antes ?? null) !== (despues ?? null)) {
      cambios.push({ seccion: 'Identidad', campo: ETIQUETA_CAMPO_IDENTIDAD[campo], antes: antes ?? null, despues: despues ?? null })
    }
  }

  const paletaAntes = actual.paleta ?? PALETA_POR_DEFECTO
  const paletaDespues = importada.paleta ?? PALETA_POR_DEFECTO
  for (const rol of ROLES_PALETA as readonly RolPaleta[]) {
    if (paletaAntes[rol] !== paletaDespues[rol]) {
      cambios.push({ seccion: 'Apariencia', campo: DEFINICION_ROLES[rol].etiqueta, antes: paletaAntes[rol], despues: paletaDespues[rol] })
    }
  }

  if (actual.duracionEntrenamientoMinutos !== importada.duracionEntrenamientoMinutos) {
    cambios.push({
      seccion: 'General',
      campo: 'Duración por defecto de entrenamiento',
      antes: `${actual.duracionEntrenamientoMinutos} min`,
      despues: `${importada.duracionEntrenamientoMinutos} min`,
    })
  }

  if (importada.zonaHoraria !== null && actual.zonaHoraria !== importada.zonaHoraria) {
    cambios.push({ seccion: 'General', campo: 'Zona horaria', antes: actual.zonaHoraria, despues: importada.zonaHoraria })
  }

  for (const tipo of ['escudo', 'login'] as const) {
    if (importada.imagenes[tipo].accion === 'sustituir') {
      cambios.push({ seccion: 'Imágenes', campo: CONFIGURACION_IMAGEN[tipo].etiqueta, antes: 'Imagen actual', despues: 'Imagen del archivo' })
    }
  }

  return cambios
}

/**
 * Respuesta de POST /api/club/importar-configuracion: `cambios` solo al
 * previsualizar; al aplicar, los avisos (imágenes que no venían).
 */
export type RespuestaImportarConfiguracion =
  | { ok: true; cambios?: CambioConfiguracion[]; avisos: string[] }
  | { ok: false; error: string; errores?: string[] }

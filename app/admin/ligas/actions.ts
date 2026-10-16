'use server'

import { revalidatePath } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { borrarImagenesClub, procesarImagenClub, subirImagenClub } from '@/lib/imagenesClub'
import { actualizarEdicion, actualizarLiga, crearEdicion, crearLiga } from '@/lib/ligas/ligasDeClub'
import { validarNombreLiga, validarReglasLiga, type ErroresReglasLiga } from '@/lib/ligas/reglasLiga'

export type ResultadoLiga =
  | { ok: true }
  | { ok: false; error: string; errores?: ErroresReglasLiga & { nombre?: string; logo?: string } }

const ERROR_GENERICO = 'No se han podido guardar los cambios. Inténtalo de nuevo.'
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Usuario con `gestionarDeportivo` (admin y director técnico), o el error que devolver. */
async function autorizar(): Promise<{ ok: true; usuarioId: string } | { ok: false; error: string }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' }
  const autorizado = await conTransaccion((client) => comprobarPermiso(client, 'gestionarDeportivo'), usuarioId)
  if (!autorizado) return { ok: false, error: 'No tienes permiso para gestionar las ligas.' }
  return { ok: true, usuarioId }
}

/** La liga aparece también en «Organizadores» de Temporadas. */
function revalidar() {
  revalidatePath('/admin/ligas')
  revalidatePath('/admin/temporadas', 'layout')
}

/** Logotipo del formulario validado y subido al bucket `club`, `null` si no hay archivo, o el error. */
async function subirLogo(formData: FormData): Promise<{ ok: true; url: string | null } | { ok: false; error: string }> {
  const archivo = formData.get('logo')
  if (!(archivo instanceof File) || archivo.size === 0) return { ok: true, url: null }
  const procesada = await procesarImagenClub(archivo, 'liga')
  if (!procesada.ok) return { ok: false, error: procesada.error }
  const url = await subirImagenClub(procesada.imagen, 'liga')
  if (!url) return { ok: false, error: 'No se ha podido subir el logotipo. Inténtalo de nuevo.' }
  return { ok: true, url }
}

/**
 * Alta (`id` = null) o edición de una liga: nombre y logotipo. Mismo orden
 * que los patrocinadores: permiso → validar → subir el logotipo → escribir
 * (ya confirmado, borrar el anterior); si la escritura falla, se borra el
 * recién subido. El logotipo es obligatorio al crear; al editar, sin archivo
 * nuevo se conserva.
 */
export async function guardarLiga(id: string | null, formData: FormData): Promise<ResultadoLiga> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (id !== null && !RE_UUID.test(id)) return { ok: false, error: 'La liga ya no existe. Recarga la página.' }

  const nombre = validarNombreLiga(formData.get('nombre'))
  const sinLogo = id === null && !(formData.get('logo') instanceof File && (formData.get('logo') as File).size > 0)
  if (!nombre.ok || sinLogo) {
    return {
      ok: false,
      error: 'Revisa los campos marcados.',
      errores: { ...(nombre.ok ? {} : { nombre: nombre.error }), ...(sinLogo ? { logo: 'El logotipo es obligatorio.' } : {}) },
    }
  }

  const logo = await subirLogo(formData)
  if (!logo.ok) return { ok: false, error: logo.error, errores: { logo: logo.error } }

  let resultado: { ok: true; logoAnterior: string | null } | { ok: false; error: string }
  try {
    resultado = await conTransaccion(async (client) => {
      if (id === null) {
        const alta = await crearLiga(client, nombre.nombre, logo.url as string)
        return alta.ok ? { ok: true as const, logoAnterior: null } : alta
      }
      return actualizarLiga(client, id, nombre.nombre, logo.url)
    }, autorizacion.usuarioId)
  } catch {
    resultado = { ok: false, error: ERROR_GENERICO }
  }

  if (!resultado.ok) {
    await borrarImagenesClub([logo.url])
    return resultado
  }
  await borrarImagenesClub([resultado.logoAnterior])
  revalidar()
  return { ok: true }
}

/** Alta de la edición de una liga en una temporada, con sus reglas. */
export async function guardarEdicionLiga(
  ligaId: string,
  temporadaId: string,
  reglasEntrada: unknown
): Promise<ResultadoLiga> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!RE_UUID.test(ligaId) || !RE_UUID.test(temporadaId)) return { ok: false, error: 'La liga o la temporada ya no existen. Recarga la página.' }

  const reglas = validarReglasLiga(reglasEntrada)
  if (!reglas.ok) return { ok: false, error: 'Revisa los campos marcados.', errores: reglas.errores }

  try {
    const resultado = await conTransaccion((client) => crearEdicion(client, ligaId, temporadaId, reglas.reglas), autorizacion.usuarioId)
    if (!resultado.ok) return resultado
  } catch {
    return { ok: false, error: ERROR_GENERICO }
  }
  revalidar()
  return { ok: true }
}

/** Cambia las reglas de una edición existente. */
export async function actualizarEdicionLiga(edicionId: string, reglasEntrada: unknown): Promise<ResultadoLiga> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!RE_UUID.test(edicionId)) return { ok: false, error: 'La edición ya no existe. Recarga la página.' }

  const reglas = validarReglasLiga(reglasEntrada)
  if (!reglas.ok) return { ok: false, error: 'Revisa los campos marcados.', errores: reglas.errores }

  try {
    const resultado = await conTransaccion((client) => actualizarEdicion(client, edicionId, reglas.reglas), autorizacion.usuarioId)
    if (!resultado.ok) return resultado
  } catch {
    return { ok: false, error: ERROR_GENERICO }
  }
  revalidar()
  return { ok: true }
}

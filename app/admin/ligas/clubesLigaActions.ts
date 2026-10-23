'use server'

import { conTransaccion } from '@/lib/db/conTransaccion'
import { accionConPermiso, autorizarPermiso } from '@/lib/actions/accion'
import { borrarImagenesClub, procesarImagenClub, subirImagenClub } from '@/lib/imagenesClub'
import { actualizarClubLiga, crearClubLiga, eliminarClubLiga } from '@/lib/ligas/clubesLiga'
import { validarClubLiga } from '@/lib/ligas/clubesLigaValidacion'
import { ERROR_GENERICO, ERROR_SIN_PERMISO_LIGAS, type ResultadoEdicionLiga, opcionesLigas, revalidar } from './ligasComun'
import { esUuid } from '@/lib/validacion'

export type ResultadoClubLiga = { ok: true } | { ok: false; error: string; errores?: Record<string, string> }

/** Escudo del formulario validado y subido al bucket `club`, `null` si no hay archivo, o el error. */
async function subirEscudoClub(formData: FormData): Promise<{ ok: true; url: string | null } | { ok: false; error: string }> {
  const archivo = formData.get('escudo')
  if (!(archivo instanceof File) || archivo.size === 0) return { ok: true, url: null }
  const procesada = await procesarImagenClub(archivo, 'escudo')
  if (!procesada.ok) return { ok: false, error: procesada.error }
  const url = await subirImagenClub(procesada.imagen, 'escudo')
  if (!url) return { ok: false, error: 'No se ha podido subir el escudo. Inténtalo de nuevo.' }
  return { ok: true, url }
}

/**
 * Alta (`clubId` = null) o edición de un club de la liga: nombre, escudo y
 * contacto (opcionales). Mismo orden que la liga: permiso → validar → subir el
 * escudo → escribir (ya confirmado, borrar el anterior).
 */
export async function guardarClubLiga(edicionId: string, clubId: number | null, formData: FormData): Promise<ResultadoClubLiga> {
  // El escudo se sube fuera de la transacción: solo se autoriza antes.
  const autorizacion = await autorizarPermiso('gestionarDeportivo', ERROR_SIN_PERMISO_LIGAS)
  if (!autorizacion.ok) return autorizacion
  if (!esUuid(edicionId) || (clubId !== null && !Number.isInteger(clubId))) return { ok: false, error: 'La edición ya no existe. Recarga la página.' }
  const validacion = validarClubLiga({
    nombre: formData.get('nombre'),
    contactoPersona: formData.get('contactoPersona'),
    contactoEmail: formData.get('contactoEmail'),
    contactoNotas: formData.get('contactoNotas'),
  })
  if (!validacion.ok) return { ok: false, error: 'Revisa los campos marcados.', errores: validacion.errores as Record<string, string> }
  const escudo = await subirEscudoClub(formData)
  if (!escudo.ok) return { ok: false, error: escudo.error, errores: { escudo: escudo.error } }

  let resultado: { ok: true; escudoAnterior: string | null } | { ok: false; error: string }
  try {
    resultado = await conTransaccion(async (client) => {
      if (clubId === null) {
        const alta = await crearClubLiga(client, edicionId, validacion.club, escudo.url)
        return alta.ok ? { ok: true as const, escudoAnterior: null } : alta
      }
      return actualizarClubLiga(client, edicionId, clubId, validacion.club, escudo.url)
    }, autorizacion.usuarioId)
  } catch {
    resultado = { ok: false, error: ERROR_GENERICO }
  }
  if (!resultado.ok) {
    await borrarImagenesClub([escudo.url])
    return resultado
  }
  await borrarImagenesClub([resultado.escudoAnterior])
  revalidar()
  return { ok: true }
}

/** Borra un club sin equipos en la liga (y su escudo). */
export async function eliminarClubDeLiga(edicionId: string, clubId: number): Promise<ResultadoEdicionLiga> {
  if (!esUuid(edicionId) || !Number.isInteger(clubId)) return { ok: false, error: 'El club ya no existe. Recarga la página.' }
  const resultado = await accionConPermiso(
    'gestionarDeportivo',
    (client) => eliminarClubLiga(client, edicionId, clubId),
    opcionesLigas('Error al eliminar el club de la liga:')
  )
  if (!resultado.ok) return resultado
  await borrarImagenesClub([resultado.escudoUrl])
  revalidar()
  return { ok: true }
}

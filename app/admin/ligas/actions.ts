'use server'

import { conTransaccion } from '@/lib/db/conTransaccion'
import { accionConPermiso, autorizarPermiso } from '@/lib/actions/accion'
import { borrarImagenesClub, procesarImagenClub, subirImagenClub } from '@/lib/imagenesClub'
import { actualizarEdicion, actualizarLiga, crearEdicion, crearLiga, eliminarLiga } from '@/lib/ligas/ligasDeClub'
import { validarColoresLiga } from '@/lib/ligas/coloresLiga'
import { validarNombreLiga, validarReglasLiga } from '@/lib/ligas/reglasLiga'
import { ERROR_GENERICO, ERROR_SIN_PERMISO_LIGAS, type ResultadoEdicionLiga, type ResultadoLiga, opcionesLigas, revalidar } from './ligasComun'
import { esUuid } from '@/lib/validacion'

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
 * Alta (`id` = null) o edición de una liga: nombre, logotipo y los colores
 * opcionales de sus actas públicas. Mismo orden que los patrocinadores: permiso → validar → subir el logotipo → escribir
 * (ya confirmado, borrar el anterior); si la escritura falla, se borra el
 * recién subido. El logotipo es obligatorio al crear; al editar, sin archivo
 * nuevo se conserva.
 */
export async function guardarLiga(id: string | null, formData: FormData): Promise<ResultadoLiga> {
  // El logotipo se sube fuera de la transacción: solo se autoriza antes.
  const autorizacion = await autorizarPermiso('gestionarDeportivo', ERROR_SIN_PERMISO_LIGAS)
  if (!autorizacion.ok) return autorizacion
  if (id !== null && !esUuid(id)) return { ok: false, error: 'La liga ya no existe. Recarga la página.' }

  const nombre = validarNombreLiga(formData.get('nombre'))
  const colores = validarColoresLiga(formData.get('colorPrimario'), formData.get('colorSecundario'))
  const sinLogo = id === null && !(formData.get('logo') instanceof File && (formData.get('logo') as File).size > 0)
  if (!nombre.ok || sinLogo || !colores.ok) {
    return {
      ok: false,
      error: 'Revisa los campos marcados.',
      errores: {
        ...(nombre.ok ? {} : { nombre: nombre.error }),
        ...(sinLogo ? { logo: 'El logotipo es obligatorio.' } : {}),
        ...(colores.ok ? {} : colores.errores),
      },
    }
  }

  const logo = await subirLogo(formData)
  if (!logo.ok) return { ok: false, error: logo.error, errores: { logo: logo.error } }

  let resultado: { ok: true; logoAnterior: string | null } | { ok: false; error: string }
  try {
    resultado = await conTransaccion(async (client) => {
      if (id === null) {
        const alta = await crearLiga(client, nombre.nombre, logo.url as string, colores.colores)
        return alta.ok ? { ok: true as const, logoAnterior: null } : alta
      }
      return actualizarLiga(client, id, nombre.nombre, logo.url, colores.colores)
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
  if (!esUuid(ligaId) || !esUuid(temporadaId)) return { ok: false, error: 'La liga o la temporada ya no existen. Recarga la página.' }

  const reglas = validarReglasLiga(reglasEntrada)
  if (!reglas.ok) return { ok: false, error: 'Revisa los campos marcados.', errores: reglas.errores }

  const resultado = await accionConPermiso(
    'gestionarDeportivo',
    (client) => crearEdicion(client, ligaId, temporadaId, reglas.reglas),
    opcionesLigas('Error al crear la edición de la liga:')
  )
  if (!resultado.ok) return resultado
  revalidar()
  return { ok: true }
}

/** Cambia las reglas de una edición existente. */
export async function actualizarEdicionLiga(edicionId: string, reglasEntrada: unknown): Promise<ResultadoLiga> {
  if (!esUuid(edicionId)) return { ok: false, error: 'La edición ya no existe. Recarga la página.' }

  const reglas = validarReglasLiga(reglasEntrada)
  if (!reglas.ok) return { ok: false, error: 'Revisa los campos marcados.', errores: reglas.errores }

  const resultado = await accionConPermiso(
    'gestionarDeportivo',
    (client) => actualizarEdicion(client, edicionId, reglas.reglas),
    opcionesLigas('Error al actualizar la edición de la liga:')
  )
  if (!resultado.ok) return resultado
  revalidar()
  return { ok: true }
}

/** Borra una liga sin resultados confirmados, con todo lo suyo (y sus imágenes). */
export async function eliminarLigaDeClub(ligaId: string): Promise<ResultadoEdicionLiga> {
  if (!esUuid(ligaId)) return { ok: false, error: 'La liga ya no existe. Recarga la página.' }
  const resultado = await accionConPermiso(
    'gestionarDeportivo',
    (client) => eliminarLiga(client, ligaId),
    opcionesLigas('Error al eliminar la liga:')
  )
  if (!resultado.ok) return resultado
  await borrarImagenesClub(resultado.imagenes)
  revalidar()
  return { ok: true }
}

'use server'

import { revalidatePath } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerConfiguracionGuardadaClub, obtenerIdentidadClub, obtenerZonaClub, type IdentidadClub } from '@/lib/club'
import { construirConfiguracionPortable, nombreArchivoConfiguracion } from '@/lib/configuracionPortable'
import { validarIdentidadClub, type CampoIdentidadClub } from '@/lib/identidadClub'
import type { TipoImagenClub } from '@/lib/formatoImagenClub'
import {
  borrarImagenesClub,
  imagenClubParaExportar,
  procesarImagenClub,
  subirImagenClub,
  type ImagenProcesada,
} from '@/lib/imagenesClub'
import { obtenerVersionAplicacion } from '@/lib/versionAplicacion'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { datosSeguros } from '@/lib/actions/erroresBD'

export type ResultadoGuardarIdentidad =
  | { ok: true; identidad: IdentidadClub }
  | { ok: false; error: string; errores?: Partial<Record<CampoIdentidadClub, string>> }

const ERROR_GENERICO = 'No se han podido guardar los cambios. Inténtalo de nuevo.'

/**
 * Qué hacer con una imagen al guardar: `archivo` la sustituye, `eliminar`
 * la quita y, sin ninguno de los dos, se conserva la actual.
 */
function accionImagen(formData: FormData, tipo: TipoImagenClub): { archivo: File | null; eliminar: boolean } {
  const archivo = formData.get(`imagen-${tipo}`)
  return {
    archivo: archivo instanceof File && archivo.size > 0 ? archivo : null,
    eliminar: formData.get(`eliminar-${tipo}`) === '1',
  }
}

/**
 * Guarda la pestaña Identidad completa (feature #672): datos del club y,
 * si han cambiado, escudo e imagen del login. Solo `gestionarClub`. Orden:
 * permiso → validar todo → subir las imágenes nuevas → actualizar la fila →
 * (ya confirmado) borrar las anteriores. Si algo falla tras subir, se borran
 * las recién subidas y la fila queda como estaba.
 */
export async function guardarIdentidadClub(formData: FormData): Promise<ResultadoGuardarIdentidad> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' }

  const autorizado = await conTransaccion((client) => comprobarPermiso(client, 'gestionarClub'), usuarioId)
  if (!autorizado) return { ok: false, error: 'No tienes permiso para cambiar la identidad del club.' }

  let entrada: unknown
  try {
    entrada = JSON.parse(String(formData.get('datos') ?? '{}'))
  } catch {
    return { ok: false, error: ERROR_GENERICO }
  }
  const validacion = validarIdentidadClub(entrada, fechaHoyEnZonaClub(await obtenerZonaClub()).fechaISO)
  if (!validacion.ok) {
    return { ok: false, error: 'Revisa los campos marcados.', errores: validacion.errores }
  }
  const datos = validacion.datos

  const imagenes: Partial<Record<TipoImagenClub, ImagenProcesada>> = {}
  const eliminar: Record<TipoImagenClub, boolean> = { escudo: false, login: false }
  for (const tipo of ['escudo', 'login'] as const) {
    const { archivo, eliminar: quitar } = accionImagen(formData, tipo)
    if (archivo) {
      const procesada = await procesarImagenClub(archivo, tipo)
      if (!procesada.ok) return { ok: false, error: procesada.error }
      imagenes[tipo] = procesada.imagen
    } else {
      eliminar[tipo] = quitar
    }
  }

  const subidas: Partial<Record<TipoImagenClub, string>> = {}
  for (const tipo of ['escudo', 'login'] as const) {
    const imagen = imagenes[tipo]
    if (!imagen) continue
    const url = await subirImagenClub(imagen, tipo)
    if (!url) {
      await borrarImagenesClub(Object.values(subidas))
      return { ok: false, error: 'No se ha podido subir la imagen. Inténtalo de nuevo.' }
    }
    subidas[tipo] = url
  }

  let anteriores: { escudoUrl: string | null; loginImagenUrl: string | null }
  try {
    anteriores = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ escudoUrl: string | null; loginImagenUrl: string | null }>(
        `select escudo_url as "escudoUrl", login_imagen_url as "loginImagenUrl" from clubes limit 1 for update`
      )
      const actual = rows[0]
      const escudoUrl = subidas.escudo ?? (eliminar.escudo ? null : actual.escudoUrl)
      const loginImagenUrl = subidas.login ?? (eliminar.login ? null : actual.loginImagenUrl)
      // La policy "Solo admin gestiona clubes" (es_admin()) es la barrera de
      // la base de datos; el permiso de arriba, la de la aplicación.
      const { rowCount } = await client.query(
        `update clubes set
           nombre = $1, nombre_corto = $2, subtitulo = $3, ciudad = $4, email_contacto = $5,
           telefono = $6, web = $7, descripcion = $8, cif = $9, numero_registro = $10,
           fecha_constitucion = $11, red_instagram = $12, red_x = $13, red_facebook = $14,
           red_youtube = $15, escudo_url = $16, login_imagen_url = $17`,
        [
          datos.nombre,
          datos.nombreCorto,
          datos.subtitulo,
          datos.ciudad,
          datos.emailContacto,
          datos.telefono,
          datos.web,
          datos.descripcion,
          datos.cif,
          datos.numeroRegistro,
          datos.fechaConstitucion,
          datos.redInstagram,
          datos.redX,
          datos.redFacebook,
          datos.redYoutube,
          escudoUrl,
          loginImagenUrl,
        ]
      )
      if (rowCount !== 1) throw new Error('clubes: fila no actualizada')
      return actual
    }, usuarioId)
  } catch (error) {
    console.error('guardarIdentidadClub:', datosSeguros(error))
    await borrarImagenesClub(Object.values(subidas))
    return { ok: false, error: ERROR_GENERICO }
  }

  // Ya confirmado: las imágenes sustituidas o eliminadas dejan de usarse.
  await borrarImagenesClub([
    subidas.escudo || eliminar.escudo ? anteriores.escudoUrl : null,
    subidas.login || eliminar.login ? anteriores.loginImagenUrl : null,
  ])

  // Cabecera, login, título y favicon de toda la app leen estos datos.
  revalidatePath('/', 'layout')
  return { ok: true, identidad: await obtenerIdentidadClub() }
}

export type ResultadoExportarConfiguracion =
  | { ok: true; nombreArchivo: string; contenido: string }
  | { ok: false; error: string }

/**
 * "Exportar configuración" (feature #677): JSON con los valores guardados
 * de Identidad, Apariencia y General (lib/configuracionPortable.ts), para
 * personalizar otra instalación. Lee siempre la BD, nunca lo pendiente del
 * formulario. Solo `gestionarClub`. Sin datos operativos ni credenciales.
 */
export async function exportarConfiguracionClub(): Promise<ResultadoExportarConfiguracion> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' }

  const autorizado = await conTransaccion((client) => comprobarPermiso(client, 'gestionarClub'), usuarioId)
  if (!autorizado) return { ok: false, error: 'No tienes permiso para exportar la configuración del club.' }

  try {
    const [guardada, version, zona] = await Promise.all([obtenerConfiguracionGuardadaClub(), obtenerVersionAplicacion(), obtenerZonaClub()])
    const [escudo, login] = await Promise.all([
      imagenClubParaExportar(guardada.escudoUrl, 'escudo'),
      imagenClubParaExportar(guardada.loginImagenUrl, 'login'),
    ])
    const configuracion = construirConfiguracionPortable(guardada, { escudo, login }, {
      exportadoEn: new Date().toISOString(),
      versionAplicacion: version.version,
    })
    return {
      ok: true,
      nombreArchivo: nombreArchivoConfiguracion(guardada.identidad.nombreCorto, fechaHoyEnZonaClub(zona).fechaISO),
      contenido: JSON.stringify(configuracion, null, 2),
    }
  } catch (error) {
    console.error('exportarConfiguracionClub:', datosSeguros(error))
    return { ok: false, error: 'No se ha podido exportar la configuración. Inténtalo de nuevo.' }
  }
}

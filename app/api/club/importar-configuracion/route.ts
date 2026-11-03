import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerConfiguracionGuardadaClub, obtenerZonaClub } from '@/lib/club'
import type { TipoImagenClub } from '@/lib/formatoImagenClub'
import { borrarImagenesClub, procesarImagenClub, subirImagenClub, type ImagenProcesada } from '@/lib/imagenesClub'
import {
  ERROR_FORMATO_CONFIGURACION,
  TAMANO_MAXIMO_FICHERO_CONFIGURACION_MB,
  TAMANO_MAXIMO_IMAGEN_IMPORTADA_KB,
  interpretarConfiguracionPortable,
  resumirCambiosConfiguracion,
  type RespuestaImportarConfiguracion,
} from '@/lib/importarConfiguracion'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { datosSeguros } from '@/lib/actions/erroresBD'

const ERROR_GENERICO = 'No se ha podido importar la configuración. Inténtalo de nuevo.'

function responder(cuerpo: RespuestaImportarConfiguracion, status = 200) {
  return NextResponse.json(cuerpo, { status })
}

// Importar configuración portable (issue #725, Ajustes › Identidad). Ruta y
// no Server Action: el fichero lleva las dos imágenes en base64 y puede
// pasar del límite de 1 MB de las Server Actions. Cuerpo JSON
// `{ modo: 'previsualizar' | 'aplicar', configuracion }`:
// - previsualizar: valida todo y devuelve lo que cambiaría, sin escribir.
// - aplicar: vuelve a validar todo (no se fía de la previsualización) y lo
//   aplica de una vez — imágenes subidas antes, un único UPDATE de `clubes`
//   y, ya confirmado, se borran las anteriores. Si algo falla, se borran las
//   recién subidas y la fila queda como estaba.
// Solo `gestionarClub`. Nunca crea usuarios, personas ni datos operativos:
// solo toca la fila de `clubes` y el bucket `club`.
export async function POST(peticion: Request) {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return responder({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' }, 401)

  const autorizado = await conTransaccion((client) => comprobarPermiso(client, 'gestionarClub'), usuarioId)
  if (!autorizado) return responder({ ok: false, error: 'No tienes permiso para importar la configuración del club.' }, 403)

  const maximo = TAMANO_MAXIMO_FICHERO_CONFIGURACION_MB * 1024 * 1024
  const texto = await peticion.text()
  if (texto.length > maximo) {
    return responder({ ok: false, error: `El archivo supera el máximo de ${TAMANO_MAXIMO_FICHERO_CONFIGURACION_MB} MB.` }, 413)
  }
  let cuerpo: { modo?: unknown; configuracion?: unknown }
  try {
    cuerpo = JSON.parse(texto)
  } catch {
    return responder({ ok: false, error: ERROR_FORMATO_CONFIGURACION }, 400)
  }
  const modo = cuerpo?.modo
  if (modo !== 'previsualizar' && modo !== 'aplicar') return responder({ ok: false, error: ERROR_GENERICO }, 400)

  const interpretacion = interpretarConfiguracionPortable(cuerpo.configuracion, fechaHoyEnZonaClub(await obtenerZonaClub()).fechaISO)
  if (!interpretacion.ok) {
    return responder({ ok: false, error: 'El archivo no se puede importar.', errores: interpretacion.errores }, 422)
  }
  const { configuracion, avisos } = interpretacion

  // Mismo procesado que una imagen elegida en el formulario: contenido real
  // con `sharp`, recodificada y sin EXIF.
  const imagenes: Partial<Record<TipoImagenClub, ImagenProcesada>> = {}
  const erroresImagen: string[] = []
  for (const tipo of ['escudo', 'login'] as const) {
    const imagen = configuracion.imagenes[tipo]
    if (imagen.accion !== 'sustituir') continue
    const procesada = await procesarImagenClub(new Blob([new Uint8Array(imagen.contenido)]), tipo, TAMANO_MAXIMO_IMAGEN_IMPORTADA_KB)
    if (procesada.ok) imagenes[tipo] = procesada.imagen
    else erroresImagen.push(procesada.error)
  }
  if (erroresImagen.length > 0) {
    return responder({ ok: false, error: 'El archivo no se puede importar.', errores: erroresImagen }, 422)
  }

  if (modo === 'previsualizar') {
    try {
      const actual = await obtenerConfiguracionGuardadaClub()
      return responder({ ok: true, cambios: resumirCambiosConfiguracion(actual, configuracion), avisos })
    } catch (error) {
      console.error('importar-configuracion (previsualizar):', datosSeguros(error))
      return responder({ ok: false, error: ERROR_GENERICO }, 500)
    }
  }

  const subidas: Partial<Record<TipoImagenClub, string>> = {}
  for (const tipo of ['escudo', 'login'] as const) {
    const imagen = imagenes[tipo]
    if (!imagen) continue
    const url = await subirImagenClub(imagen, tipo)
    if (!url) {
      await borrarImagenesClub(Object.values(subidas))
      return responder({ ok: false, error: 'No se ha podido subir la imagen. Inténtalo de nuevo.' }, 500)
    }
    subidas[tipo] = url
  }

  const { identidad: datos, paleta, duracionEntrenamientoMinutos, zonaHoraria } = configuracion
  let anteriores: { escudoUrl: string | null; loginImagenUrl: string | null }
  try {
    anteriores = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ escudoUrl: string | null; loginImagenUrl: string | null }>(
        `select escudo_url as "escudoUrl", login_imagen_url as "loginImagenUrl" from clubes limit 1 for update`
      )
      const actual = rows[0]
      // La policy "Solo admin gestiona clubes" (es_admin()) es la barrera de
      // la base de datos; el permiso de arriba, la de la aplicación.
      const { rowCount } = await client.query(
        `update clubes set
           nombre = $1, nombre_corto = $2, subtitulo = $3, ciudad = $4, email_contacto = $5,
           telefono = $6, web = $7, descripcion = $8, cif = $9, numero_registro = $10,
           fecha_constitucion = $11, red_instagram = $12, red_x = $13, red_facebook = $14,
           red_youtube = $15, escudo_url = $16, login_imagen_url = $17, paleta = $18,
           duracion_entrenamiento_minutos = $19, zona_horaria = coalesce($20, zona_horaria),
           nombre_app = $21`,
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
          subidas.escudo ?? actual.escudoUrl,
          subidas.login ?? actual.loginImagenUrl,
          paleta === null ? null : JSON.stringify(paleta),
          duracionEntrenamientoMinutos,
          zonaHoraria,
          datos.nombreApp,
        ]
      )
      if (rowCount !== 1) throw new Error('clubes: fila no actualizada')
      return actual
    }, usuarioId)
  } catch (error) {
    console.error('importar-configuracion (aplicar):', datosSeguros(error))
    await borrarImagenesClub(Object.values(subidas))
    return responder({ ok: false, error: ERROR_GENERICO }, 500)
  }

  // Ya confirmado: las imágenes sustituidas dejan de usarse.
  await borrarImagenesClub([subidas.escudo ? anteriores.escudoUrl : null, subidas.login ? anteriores.loginImagenUrl : null])

  // Cabecera, login, título, favicon y paleta de toda la app leen estos datos.
  revalidatePath('/', 'layout')
  return responder({ ok: true, avisos })
}

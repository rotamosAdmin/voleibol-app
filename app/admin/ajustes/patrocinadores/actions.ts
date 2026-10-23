'use server'

import { revalidatePath } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { borrarImagenesClub, procesarImagenClub, subirImagenClub } from '@/lib/imagenesClub'
import { listarPatrocinadores } from '@/lib/obtenerPatrocinadores'
import { validarPatrocinador, type CampoPatrocinador, type Patrocinador } from '@/lib/patrocinadores'
import { datosSeguros } from '@/lib/actions/erroresBD'

export type ResultadoPatrocinadores =
  | { ok: true; patrocinadores: Patrocinador[] }
  | { ok: false; error: string; errores?: Partial<Record<CampoPatrocinador | 'logo', string>> }

const ERROR_GENERICO = 'No se han podido guardar los cambios. Inténtalo de nuevo.'
const ERROR_NO_EXISTE = 'El patrocinador ya no existe. Recarga la página.'
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Usuario con `gestionarClub`, o el error que devolver. Solo el admin (feature #812). */
async function autorizar(): Promise<{ ok: true; usuarioId: string } | { ok: false; error: string }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' }
  const autorizado = await conTransaccion((client) => comprobarPermiso(client, 'gestionarClub'), usuarioId)
  if (!autorizado) return { ok: false, error: 'No tienes permiso para gestionar los patrocinadores.' }
  return { ok: true, usuarioId }
}

/** Login, cabecera y footer (#813-#815) muestran los patrocinadores en toda la app. */
function revalidar() {
  revalidatePath('/', 'layout')
}

/**
 * Logotipo del formulario ya validado y subido al bucket `club` (mismo
 * mecanismo que el escudo, lib/imagenesClub.ts), `null` si no se ha elegido
 * ninguno, o el error.
 */
async function subirLogo(formData: FormData): Promise<{ ok: true; url: string | null } | { ok: false; error: string }> {
  const archivo = formData.get('logo')
  if (!(archivo instanceof File) || archivo.size === 0) return { ok: true, url: null }
  const procesada = await procesarImagenClub(archivo, 'patrocinador')
  if (!procesada.ok) return { ok: false, error: procesada.error }
  const url = await subirImagenClub(procesada.imagen, 'patrocinador')
  if (!url) return { ok: false, error: 'No se ha podido subir el logotipo. Inténtalo de nuevo.' }
  return { ok: true, url }
}

function leerDatos(formData: FormData) {
  try {
    return validarPatrocinador(JSON.parse(String(formData.get('datos') ?? '{}')))
  } catch {
    return validarPatrocinador({})
  }
}

/**
 * Guarda un patrocinador nuevo (al final del orden) o los cambios de uno
 * existente (`id`). Orden como en Identidad: permiso → validar → subir el
 * logotipo → escribir la fila → (ya confirmado) borrar el anterior. Si la
 * escritura falla, se borra el recién subido. El logotipo es obligatorio
 * al crear; al editar, sin archivo nuevo se conserva.
 */
export async function guardarPatrocinador(id: string | null, formData: FormData): Promise<ResultadoPatrocinadores> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (id !== null && !RE_UUID.test(id)) return { ok: false, error: ERROR_NO_EXISTE }

  const validacion = leerDatos(formData)
  const sinLogo = id === null && !(formData.get('logo') instanceof File && (formData.get('logo') as File).size > 0)
  if (!validacion.ok || sinLogo) {
    const errores: Partial<Record<CampoPatrocinador | 'logo', string>> = validacion.ok ? {} : { ...validacion.errores }
    if (sinLogo) errores.logo = 'El logotipo es obligatorio.'
    return { ok: false, error: 'Revisa los campos marcados.', errores }
  }
  const datos = validacion.datos

  const logo = await subirLogo(formData)
  if (!logo.ok) return { ok: false, error: logo.error, errores: { logo: logo.error } }

  let resultado: { anterior: string | null; patrocinadores: Patrocinador[] } | null
  try {
    resultado = await conTransaccion(async (client) => {
      const valores = [
        datos.nombre,
        datos.web,
        datos.descripcion,
        datos.direccion,
        datos.personaContacto,
        datos.email,
        datos.telefono,
        datos.destinoLogo,
        datos.accionContacto,
      ]
      let anterior: string | null = null
      if (id === null) {
        // Bloqueo del club: dos altas a la vez no calculan el mismo `orden`.
        await client.query(`select id from clubes where id = club_unico_id() for update`)
        await client.query(
          `insert into patrocinadores
             (nombre, web, descripcion, direccion, persona_contacto, email, telefono, destino_logo,
              accion_contacto, logo_url, orden)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
                   (select coalesce(max(orden), 0) + 1 from patrocinadores))`,
          [...valores, logo.url]
        )
      } else {
        const { rows } = await client.query<{ logoUrl: string }>(
          `select logo_url as "logoUrl" from patrocinadores where id = $1 for update`,
          [id]
        )
        if (rows.length === 0) return null
        anterior = logo.url ? rows[0].logoUrl : null
        await client.query(
          `update patrocinadores set
             nombre = $1, web = $2, descripcion = $3, direccion = $4, persona_contacto = $5, email = $6,
             telefono = $7, destino_logo = $8, accion_contacto = $9, logo_url = coalesce($10, logo_url),
             updated_at = now()
           where id = $11`,
          [...valores, logo.url, id]
        )
      }
      return { anterior, patrocinadores: await listarPatrocinadores(client, { soloActivos: false }) }
    }, autorizacion.usuarioId)
  } catch (error) {
    console.error('guardarPatrocinador:', datosSeguros(error))
    await borrarImagenesClub([logo.url])
    return { ok: false, error: ERROR_GENERICO }
  }

  if (!resultado) {
    await borrarImagenesClub([logo.url])
    return { ok: false, error: ERROR_NO_EXISTE }
  }
  await borrarImagenesClub([resultado.anterior])
  revalidar()
  return { ok: true, patrocinadores: resultado.patrocinadores }
}

/** Activa o desactiva un patrocinador sin eliminarlo: desactivado, no se muestra en ningún sitio. */
export async function cambiarActivoPatrocinador(id: string, activo: boolean): Promise<ResultadoPatrocinadores> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!RE_UUID.test(id) || typeof activo !== 'boolean') return { ok: false, error: ERROR_NO_EXISTE }
  try {
    const patrocinadores = await conTransaccion(async (client) => {
      const { rowCount } = await client.query(
        `update patrocinadores set activo = $1, updated_at = now() where id = $2`,
        [activo, id]
      )
      return rowCount === 1 ? listarPatrocinadores(client, { soloActivos: false }) : null
    }, autorizacion.usuarioId)
    if (!patrocinadores) return { ok: false, error: ERROR_NO_EXISTE }
    revalidar()
    return { ok: true, patrocinadores }
  } catch (error) {
    console.error('cambiarActivoPatrocinador:', datosSeguros(error))
    return { ok: false, error: ERROR_GENERICO }
  }
}

/**
 * «Subir»/«Bajar»: intercambia el `orden` con el vecino en esa dirección
 * (la unicidad de `orden` es diferible, así que el intercambio cabe en la
 * transacción). En el extremo no hace nada.
 */
export async function moverPatrocinador(id: string, direccion: 'subir' | 'bajar'): Promise<ResultadoPatrocinadores> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!RE_UUID.test(id) || (direccion !== 'subir' && direccion !== 'bajar')) return { ok: false, error: ERROR_NO_EXISTE }
  try {
    const patrocinadores = await conTransaccion(async (client) => {
      // Bloquea la lista entera: dos movimientos a la vez no se cruzan.
      const { rows } = await client.query<{ id: string; orden: number }>(
        `select id, orden from patrocinadores order by orden for update`
      )
      const posicion = rows.findIndex((fila) => fila.id === id)
      if (posicion === -1) return null
      const vecino = rows[direccion === 'subir' ? posicion - 1 : posicion + 1]
      if (vecino) {
        await client.query(
          `update patrocinadores set orden = case id when $1 then $3::int else $4::int end, updated_at = now()
           where id in ($1, $2)`,
          [id, vecino.id, vecino.orden, rows[posicion].orden]
        )
      }
      return listarPatrocinadores(client, { soloActivos: false })
    }, autorizacion.usuarioId)
    if (!patrocinadores) return { ok: false, error: ERROR_NO_EXISTE }
    revalidar()
    return { ok: true, patrocinadores }
  } catch (error) {
    console.error('moverPatrocinador:', datosSeguros(error))
    return { ok: false, error: ERROR_GENERICO }
  }
}

/** Elimina un patrocinador (la pantalla lo confirma antes) y, ya confirmado, su logotipo del bucket. */
export async function eliminarPatrocinador(id: string): Promise<ResultadoPatrocinadores> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!RE_UUID.test(id)) return { ok: false, error: ERROR_NO_EXISTE }
  try {
    const resultado = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ logoUrl: string }>(
        `delete from patrocinadores where id = $1 returning logo_url as "logoUrl"`,
        [id]
      )
      if (rows.length === 0) return null
      return { logoUrl: rows[0].logoUrl, patrocinadores: await listarPatrocinadores(client, { soloActivos: false }) }
    }, autorizacion.usuarioId)
    if (!resultado) return { ok: false, error: ERROR_NO_EXISTE }
    await borrarImagenesClub([resultado.logoUrl])
    revalidar()
    return { ok: true, patrocinadores: resultado.patrocinadores }
  } catch (error) {
    console.error('eliminarPatrocinador:', datosSeguros(error))
    return { ok: false, error: 'No se ha podido eliminar el patrocinador. Inténtalo de nuevo.' }
  }
}

export type ResultadoOrdenAleatorio = { ok: true; ordenAleatorio: boolean } | { ok: false; error: string }

/**
 * «Orden aleatorio» (feature #819): activado, login, cabecera y pie muestran
 * los activos barajados en cada carga; desactivado, en el orden de la lista.
 * La policy "Solo admin gestiona clubes" (es_admin()) es la barrera de la
 * base de datos; `gestionarClub`, la de la aplicación (como Ajustes › General).
 */
export async function cambiarOrdenAleatorioPatrocinadores(ordenAleatorio: boolean): Promise<ResultadoOrdenAleatorio> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (typeof ordenAleatorio !== 'boolean') return { ok: false, error: ERROR_GENERICO }
  try {
    await conTransaccion(async (client) => {
      const { rowCount } = await client.query(`update clubes set patrocinadores_orden_aleatorio = $1`, [ordenAleatorio])
      if (rowCount !== 1) throw new Error('clubes: fila no actualizada')
    }, autorizacion.usuarioId)
  } catch (error) {
    console.error('cambiarOrdenAleatorioPatrocinadores:', datosSeguros(error))
    return { ok: false, error: ERROR_GENERICO }
  }
  revalidar()
  return { ok: true, ordenAleatorio }
}

'use server'

import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermisoSobrePersonas } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarEnlaceRecuperacion } from '@/lib/auth/recuperacion'
import { interpretarFechaNacimiento, type FechaNacimiento } from '@/lib/fechaNacimiento'

export type ResultadoPersonas = { ok: true } | { ok: false; error: string }

// Feature #581: también una secretaria (`gestionarPersonas`), salvo sobre
// un admin u otra secretaria (`comprobarPermisoSobrePersonas`).
const ERROR_NO_ADMIN = 'No tienes permiso para hacer esto.'

/**
 * Sustituye a `actualizarNombreEntrenador`/`actualizarNombreDeportista`/
 * `actualizarNombreFamilia` (issue #276): las tres eran idénticas salvo el
 * nombre — no hace falta una función por rol. Amplía además a `telefono`
 * (issue #276), a `dni`/`emailContacto`/`direccion` (issue #280, migración
 * `add-datos-ampliados-personas`) y a `email` — el de login de `usuarios`
 * (issue #297: antes de la #280 era el único email editable desde aquí; la
 * #280 añadió `personas.email` como contacto opcional pero dejó sin forma
 * de editar el de login, que es el que de verdad hace falta poder cambiar).
 * `emailContacto` puede quedar vacío. Desde la issue #502, `email`/
 * `username` (el de login) también pueden quedar vacíos por separado — una
 * cuenta dada de alta solo con usuario no tiene email, y viceversa — pero
 * no los dos a la vez: lo impone el CHECK `usuarios_email_o_username_chk`
 * de la base de datos (más simple que repetir aquí esa comprobación).
 *
 * Feature #579: se identifica por `personas.id`, porque un deportista menor
 * de 14 no tiene cuenta. Sin `email`/`username` (persona sin cuenta) no se
 * toca `usuarios`. `fechaNacimiento` ("2012" o "01/07/2012", vacío = sin
 * fecha) solo lo envía la ficha de deportista; sin él, la fecha no cambia.
 */
export async function actualizarDatosPersona(
  personaId: string,
  datos: {
    nombre: string
    email?: string
    username?: string
    telefono: string
    dni: string
    emailContacto: string
    direccion: string
    fechaNacimiento?: string
  }
): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  let fecha: FechaNacimiento | null = null
  if (datos.fechaNacimiento?.trim()) {
    const interpretada = interpretarFechaNacimiento(datos.fechaNacimiento)
    if (interpretada.error) return { ok: false, error: interpretada.error }
    fecha = interpretada.fecha
  }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermisoSobrePersonas(client, [personaId]))) return false

      await client.query(
        `update personas set nombre = $1, telefono = $2, email = $3, direccion = $4
          where id = $5`,
        [
          datos.nombre.trim(),
          datos.telefono.trim() || null,
          datos.emailContacto.trim() || null,
          datos.direccion.trim() || null,
          personaId,
        ]
      )
      // Feature #582: el DNI vive en `datos_federativos_persona` (1:1, sin
      // fila hasta la primera edición).
      await client.query(
        `insert into datos_federativos_persona (persona_id, dni) values ($1, $2)
         on conflict (persona_id) do update set dni = excluded.dni`,
        [personaId, datos.dni.trim() || null]
      )
      if (datos.fechaNacimiento !== undefined) {
        await client.query('update personas set fecha_nacimiento = $1, fecha_nacimiento_solo_anio = $2 where id = $3', [
          fecha?.fechaISO ?? null,
          fecha?.soloAnio ?? false,
          personaId,
        ])
      }
      if (datos.email !== undefined || datos.username !== undefined) {
        await client.query("update usuarios set email = nullif($1, ''), username = nullif($2, '') where persona_id = $3", [
          datos.email?.trim() ?? '',
          datos.username?.trim() ?? '',
          personaId,
        ])
      }
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    const pgError = error as { code?: string; message?: string; constraint?: string }
    let mensaje = 'No se ha podido guardar: ' + pgError.message
    if (pgError.code === '23505') {
      mensaje =
        pgError.constraint === 'usuarios_email_unico'
          ? 'Ya existe otra cuenta con ese email. Elige uno distinto.'
          : pgError.constraint === 'usuarios_username_unico'
            ? 'Ya existe otra cuenta con ese nombre de usuario. Elige uno distinto.'
            : 'Ya existe otra persona con ese nombre. Elige uno distinto.'
    }
    if (pgError.code === '23514' && pgError.constraint === 'usuarios_email_o_username_chk') {
      mensaje = 'La cuenta necesita al menos un email o un nombre de usuario para poder entrar.'
    }
    return { ok: false, error: mensaje }
  }
}

/**
 * DNI completo de una persona, solo para el modal de edición (feature #581):
 * en el resto de la app llega enmascarado (`enmascararDni`, lib/dni.ts), así
 * que el completo no viaja al navegador hasta que alguien abre "Editar".
 * Cada lectura queda auditada (`registrar_lectura_dni`, feature #584).
 */
export async function obtenerDniPersona(
  personaId: string
): Promise<{ ok: true; dni: string | null } | { ok: false; error: string }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const resultado = await conTransaccion(async (client) => {
      if (!(await comprobarPermisoSobrePersonas(client, [personaId]))) return null
      const { rows } = await client.query<{ dni: string | null }>(
        'select dni from datos_federativos_persona where persona_id = $1',
        [personaId]
      )
      const dni = rows[0]?.dni ?? null
      // Feature #584: cada vez que alguien ve el DNI completo queda en
      // `auditoria_datos_personales` (sin el valor visto).
      if (dni) await client.query('select registrar_lectura_dni($1)', [personaId])
      return { dni }
    }, usuarioId)

    if (!resultado) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true, dni: resultado.dni }
  } catch (error) {
    return { ok: false, error: 'No se ha podido leer el DNI: ' + (error as Error).message }
  }
}

/** Sustituye a `alternarActivoEntrenador`/`alternarActivoDeportista`/`alternarActivoFamilia` (issue #276). */
export async function alternarActivoPersona(id: string, activo: boolean): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ persona_id: string }>('select persona_id from usuarios where id = $1', [id])
      if (!(await comprobarPermisoSobrePersonas(client, rows.map((fila) => fila.persona_id)))) return false

      await client.query('update usuarios set activo = $1 where id = $2', [activo, id])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido actualizar: ' + (error as Error).message }
  }
}

/**
 * Activa/desactiva una unidad familiar completa (issue #303): a diferencia
 * de `alternarActivoPersona`, una familia puede tener varios tutores (cada
 * uno con su propio `usuarios.id`), así que no hay un único id de usuario
 * que alternar — se actualiza `familias.activo` y, en cascada, el `activo`
 * de todos los tutores vinculados, en la misma transacción.
 */
export async function alternarActivoFamilia(familiaId: string, activo: boolean): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ persona_id: string }>(
        'select persona_id from familia_tutores where familia_id = $1',
        [familiaId]
      )
      if (!(await comprobarPermisoSobrePersonas(client, rows.map((fila) => fila.persona_id)))) return false

      await client.query('update familias set activo = $1 where id = $2', [activo, familiaId])
      await client.query(
        `update usuarios set activo = $1
           from familia_tutores ft
          where ft.persona_id = usuarios.persona_id and ft.familia_id = $2`,
        [activo, familiaId]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido actualizar: ' + (error as Error).message }
  }
}

/** Sustituye a `enviarEnlaceRestablecerContrasena{Entrenador,Deportista,Familia}` (issue #276). */
export async function enviarEnlaceRestablecerContrasenaPersona(email: string): Promise<ResultadoPersonas> {
  try {
    await enviarEnlaceRecuperacion(email)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido enviar el enlace: ' + (error as Error).message }
  }
}

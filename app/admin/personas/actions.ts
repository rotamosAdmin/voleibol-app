'use server'

import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, comprobarPermisoSobrePersonas } from '@/lib/auth/permisos'
import { obtenerDatosExportablesPersona } from '@/lib/compliance/exportarDatosPersona'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarEnlaceRecuperacion } from '@/lib/auth/recuperacion'
import { fijarContrasenaTemporal } from '@/lib/auth/restablecerAcceso'
import { olvidarFallosLogin } from '@/lib/auth/limiteIntentos'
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
 * Con él va `mayorDe14SinFecha` (feature #622): sin fecha, el admin declara
 * que ya ha cumplido 14; con fecha se descarta (manda la fecha).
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
    mayorDe14SinFecha?: boolean
  }
): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  let fecha: FechaNacimiento | null = null
  if (datos.fechaNacimiento !== undefined) {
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
        await client.query(
          `update personas set fecha_nacimiento = $1, fecha_nacimiento_solo_anio = $2, mayor_de_14_sin_fecha = $3
            where id = $4`,
          [fecha?.fechaISO ?? null, fecha?.soloAnio ?? false, !fecha && datos.mayorDe14SinFecha === true, personaId]
        )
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
    const resultado = await conTransaccion(async (client): Promise<ResultadoPersonas> => {
      const { rows } = await client.query<{ persona_id: string; fecha_baja: string | null }>(
        'select u.persona_id, p.fecha_baja from usuarios u join personas p on p.id = u.persona_id where u.id = $1',
        [id]
      )
      if (!(await comprobarPermisoSobrePersonas(client, rows.map((fila) => fila.persona_id)))) return { ok: false, error: ERROR_NO_ADMIN }
      // Feature #585: de baja, la cuenta solo se reactiva con la persona.
      if (activo && rows[0]?.fecha_baja) {
        return { ok: false, error: 'Esta persona está de baja: reactívala desde su ficha.' }
      }

      await client.query('update usuarios set activo = $1 where id = $2', [activo, id])
      return { ok: true }
    }, usuarioId)

    return resultado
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
/**
 * Baja lógica de una persona (feature #585, compliance/09): `fecha_baja` =
 * hoy, sin cuenta activa y fuera de los equipos en los que seguía de alta.
 * Sus datos se quedan como histórico; la fecha arranca los plazos de
 * conservación que aplica la purga. Una persona sin cuenta (menor de 14)
 * también puede darse de baja.
 */
export async function darDeBajaPersona(personaId: string): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  const hoy = fechaHoyEnZonaClub().fechaISO

  try {
    const resultado = await conTransaccion(async (client): Promise<ResultadoPersonas> => {
      if (!(await comprobarPermisoSobrePersonas(client, [personaId]))) return { ok: false, error: ERROR_NO_ADMIN }
      if (await esLaPersonaActual(client, personaId)) return { ok: false, error: 'No puedes darte de baja a ti mismo.' }

      const { rowCount } = await client.query(
        'update personas set fecha_baja = $1 where id = $2 and fecha_baja is null',
        [hoy, personaId]
      )
      if (!rowCount) return { ok: false, error: 'Esta persona ya está de baja.' }
      await client.query('update usuarios set activo = false where persona_id = $1', [personaId])
      await client.query(
        'update equipo_deportistas set fecha_baja = greatest(fecha_alta, $1::date) where persona_id = $2 and fecha_baja is null',
        [hoy, personaId]
      )
      return { ok: true }
    }, usuarioId)
    return resultado
  } catch (error) {
    return { ok: false, error: 'No se ha podido dar de baja: ' + (error as Error).message }
  }
}

/**
 * Deshace la baja lógica (feature #585): vuelve a activar la cuenta, si la
 * tiene. Los equipos no se recuperan solos: se le da de alta de nuevo desde
 * el equipo. Una persona suprimida no se puede reactivar.
 */
export async function reactivarPersona(personaId: string): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const resultado = await conTransaccion(async (client): Promise<ResultadoPersonas> => {
      if (!(await comprobarPermisoSobrePersonas(client, [personaId]))) return { ok: false, error: ERROR_NO_ADMIN }

      const { rowCount } = await client.query(
        'update personas set fecha_baja = null where id = $1 and fecha_baja is not null and suprimida_en is null',
        [personaId]
      )
      if (!rowCount) return { ok: false, error: 'Esta persona no está de baja.' }
      await client.query('update usuarios set activo = true where persona_id = $1', [personaId])
      return { ok: true }
    }, usuarioId)
    return resultado
  } catch (error) {
    return { ok: false, error: 'No se ha podido reactivar: ' + (error as Error).message }
  }
}

/**
 * Supresión (derecho de supresión con bloqueo, feature #585): irreversible,
 * solo el admin (`suprimirPersonas`). Todo el trabajo lo hace la función SQL
 * `suprimir_persona()`, que vuelve a comprobar el permiso y las reglas
 * (no un admin, no el único tutor de una familia con hijos en activo) y
 * devuelve su motivo como error.
 */
export async function suprimirPersona(personaId: string): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const resultado = await conTransaccion(async (client): Promise<ResultadoPersonas> => {
      if (!(await comprobarPermiso(client, 'suprimirPersonas'))) return { ok: false, error: ERROR_NO_ADMIN }
      await client.query('select suprimir_persona($1)', [personaId])
      return { ok: true }
    }, usuarioId)
    return resultado
  } catch (error) {
    const pgError = error as { code?: string; message?: string }
    // P0001: RAISE EXCEPTION de suprimir_persona(), mensaje ya para el usuario.
    if (pgError.code === 'P0001') return { ok: false, error: pgError.message ?? 'No se ha podido suprimir.' }
    return { ok: false, error: 'No se ha podido suprimir: ' + pgError.message }
  }
}

/**
 * Copia en JSON de los datos de una persona (derechos de acceso y
 * portabilidad, feature #585). Cada exportación queda en la auditoría
 * (`registrar_exportacion_datos`, operación EXPORTAR).
 */
export async function exportarDatosPersona(
  personaId: string
): Promise<{ ok: true; nombreArchivo: string; contenido: string } | { ok: false; error: string }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const datos = await conTransaccion(async (client) => {
      if (!(await comprobarPermisoSobrePersonas(client, [personaId]))) return null
      const exportables = await obtenerDatosExportablesPersona(client, personaId)
      if (exportables) await client.query('select registrar_exportacion_datos($1)', [personaId])
      return exportables
    }, usuarioId)

    if (!datos) return { ok: false, error: ERROR_NO_ADMIN }
    const fecha = fechaHoyEnZonaClub().fechaISO
    return {
      ok: true,
      nombreArchivo: `datos-personales-${personaId}-${fecha}.json`,
      contenido: JSON.stringify(datos, null, 2),
    }
  } catch (error) {
    return { ok: false, error: 'No se han podido exportar los datos: ' + (error as Error).message }
  }
}

async function esLaPersonaActual(client: PoolClient, personaId: string): Promise<boolean> {
  const { rows } = await client.query('select 1 from usuarios where id = app_current_user_id() and persona_id = $1', [personaId])
  return rows.length > 0
}

/**
 * Llave de "Restablecer contraseña" con email de destino (feature #646):
 * envía el enlace de recuperación a la cuenta de `personaId` — a su email
 * de login, al de contacto o a sus tutores (`enviarEnlaceRecuperacion`).
 * Recibe la persona, nunca un email: antes recibía la dirección y quien
 * tuviera el permiso podía hacer que el club escribiera a cualquiera.
 * Bugfix #652 / issue #161: comprueba el permiso en servidor, y una
 * secretaria no puede restablecer el acceso de un admin
 * (`comprobarPermisoSobrePersonas`).
 */
export async function enviarEnlaceRestablecerContrasenaPersona(personaId: string): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_NO_ADMIN }

  try {
    const cuentaActiva = await conTransaccion(async (client) => {
      if (!(await comprobarPermisoSobrePersonas(client, [personaId]))) return null
      const { rows } = await client.query('select 1 from usuarios where persona_id = $1 and activo', [personaId])
      return rows.length > 0
    }, usuarioId)
    if (cuentaActiva === null) return { ok: false, error: ERROR_NO_ADMIN }
    if (!cuentaActiva) return { ok: false, error: 'Esta persona no tiene una cuenta activa.' }

    if (!(await enviarEnlaceRecuperacion(personaId))) {
      return { ok: false, error: 'Esta cuenta no tiene ningún email al que enviar el enlace. Genera una contraseña temporal.' }
    }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido enviar el enlace: ' + (error as Error).message }
  }
}

export type ResultadoContrasenaTemporal = { ok: true; contrasena: string } | { ok: false; error: string }

/**
 * Llave de "Restablecer contraseña" sin email de destino (feature #646):
 * genera una contraseña temporal aleatoria (`fijarContrasenaTemporal`), que
 * se devuelve una sola vez para que el admin la haga llegar por otro medio,
 * resuelve las solicitudes de restablecimiento abiertas de esa persona y
 * quita los bloqueos de login de la cuenta. Mismo permiso que el enlace.
 */
export async function generarContrasenaTemporalPersona(personaId: string): Promise<ResultadoContrasenaTemporal> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_NO_ADMIN }

  try {
    const resultado = await conTransaccion(async (client) => {
      if (!(await comprobarPermisoSobrePersonas(client, [personaId]))) return 'sin-permiso' as const
      return fijarContrasenaTemporal(client, personaId, usuarioId)
    }, usuarioId)
    if (resultado === 'sin-permiso') return { ok: false, error: ERROR_NO_ADMIN }
    if (!resultado) return { ok: false, error: 'Esta persona no tiene una cuenta activa.' }

    await olvidarFallosLogin(resultado.usuarioId, true)
    return { ok: true, contrasena: resultado.contrasena }
  } catch (error) {
    return { ok: false, error: 'No se ha podido generar la contraseña: ' + (error as Error).message }
  }
}

import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso, type Permiso } from '@/lib/auth/permisos'
import { datosSeguros, ERROR_GENERICO, ERROR_SESION_CADUCADA, ERROR_SIN_PERMISO, esClaveDuplicada, traducirErrorBD } from './erroresBD'

/**
 * Envoltorio común de las Server Actions que escriben o leen con permiso
 * (techdebt #894): sesión → transacción → permiso → acción, y cualquier error
 * sale como `{ ok: false, error }` en castellano, sin detalles de la base y
 * con un log sin datos personales. No es un fichero `'use server'`: lo usan
 * los de `app/` y `lib/actions/`.
 *
 * El contrato de retorno de cada acción no cambia: `fn` devuelve su propio
 * resultado (`{ ok: true, … }` o `{ ok: false, error }`) y el envoltorio solo
 * añade los fallos de sesión, permiso y base de datos. La recarga de la
 * pantalla (`refresh()`) la sigue haciendo la acción tras el resultado.
 */

export type ErrorAccion = { ok: false; error: string }

export type OpcionesAccion = {
  /** Texto del log cuando algo falla («Error al asignar árbitros»). */
  contexto: string
  /** Mensaje si falla la base de datos y no hay una traducción mejor. */
  errorGenerico?: string
  /** Mensaje si la persona no tiene el permiso. */
  errorSinPermiso?: string
  /** Texto de una clave única repetida (23505), en lugar del genérico de `traducirErrorBD`. */
  duplicado?: string
  /** Traducción propia de un error de la base (p. ej. `mensajeErrorBorrado`); sustituye a `traducirErrorBD` y a `duplicado`. */
  traducirError?: (error: unknown) => string
}

/**
 * Opciones para una acción con nombre («No se ha podido guardar»): el log es
 * «<accion>:» y el mensaje genérico «<accion>. Inténtalo de nuevo.».
 */
export function opcionesAccion(accion: string, resto: Omit<OpcionesAccion, 'contexto'> = {}): OpcionesAccion {
  return { contexto: `${accion}:`, errorGenerico: `${accion}. Inténtalo de nuevo.`, ...resto }
}

/**
 * Quién puede hacer la acción: un permiso del rol o, cuando depende de a quién
 * afecta (`comprobarPermisoSobrePersonas`), de varios permisos a la vez o de la
 * pertenencia (`puedeEditarSesion`), una comprobación propia dentro de la
 * transacción.
 */
export type Autorizacion = Permiso | ((client: PoolClient, usuarioId: string) => Promise<boolean>)

function estaAutorizado(client: PoolClient, usuarioId: string, autorizacion: Autorizacion): Promise<boolean> {
  return typeof autorizacion === 'function' ? autorizacion(client, usuarioId) : comprobarPermiso(client, autorizacion)
}

/**
 * Sesión → transacción → `fn`, con los errores traducidos. Para acciones que
 * comprueban sus permisos dentro de `fn` (p. ej. dos permisos alternativos o la
 * identidad de la cuenta): el resto usa `accionConPermiso`.
 */
export async function accionConSesion<R extends { ok: boolean }>(
  fn: (client: PoolClient, usuarioId: string) => Promise<R | ErrorAccion>,
  opciones: Omit<OpcionesAccion, 'errorSinPermiso'>
): Promise<R | ErrorAccion> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    return await conTransaccion((client) => fn(client, usuarioId), usuarioId)
  } catch (error) {
    console.error(opciones.contexto, datosSeguros(error))
    const mensaje =
      opciones.traducirError?.(error) ??
      (opciones.duplicado && esClaveDuplicada(error) ? opciones.duplicado : traducirErrorBD(error, opciones.errorGenerico ?? ERROR_GENERICO))
    return { ok: false, error: mensaje }
  }
}

export async function accionConPermiso<R extends { ok: boolean }>(
  autorizacion: Autorizacion,
  fn: (client: PoolClient, usuarioId: string) => Promise<R>,
  opciones: OpcionesAccion
): Promise<R | ErrorAccion> {
  return accionConSesion<R>(async (client, usuarioId) => {
    if (!(await estaAutorizado(client, usuarioId, autorizacion))) {
      return { ok: false, error: opciones.errorSinPermiso ?? ERROR_SIN_PERMISO }
    }
    return fn(client, usuarioId)
  }, opciones)
}

/**
 * Lectura con permiso para las funciones que no devuelven `{ ok, error }` sino
 * el dato (o un valor vacío): sin sesión o sin permiso devuelve `sinAcceso`, y
 * un fallo de la base se propaga, como en una lectura cualquiera.
 */
export async function lecturaConPermiso<T>(
  autorizacion: Autorizacion,
  fn: (client: PoolClient, usuarioId: string) => Promise<T>,
  sinAcceso: T
): Promise<T> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return sinAcceso
  return conTransaccion(async (client) => ((await estaAutorizado(client, usuarioId, autorizacion)) ? fn(client, usuarioId) : sinAcceso), usuarioId)
}

/**
 * Solo la comprobación previa, para las acciones que después abren su propia
 * transacción (lo que migra #989): el usuario con el permiso, o el error que
 * devolver. Sustituye a los `autorizar()` que había copiados por módulo.
 */
export async function autorizarPermiso(
  permiso: Permiso,
  errorSinPermiso: string = ERROR_SIN_PERMISO
): Promise<{ ok: true; usuarioId: string } | ErrorAccion> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }
  const autorizado = await conTransaccion((client) => comprobarPermiso(client, permiso), usuarioId)
  return autorizado ? { ok: true, usuarioId } : { ok: false, error: errorSinPermiso }
}

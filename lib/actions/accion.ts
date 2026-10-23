import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso, type Permiso } from '@/lib/auth/permisos'
import { datosSeguros, ERROR_GENERICO, ERROR_SESION_CADUCADA, ERROR_SIN_PERMISO, traducirErrorBD } from './erroresBD'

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
  /** Traducción propia de un error de la base (p. ej. `mensajeErrorBorrado`); sustituye a `traducirErrorBD`. */
  traducirError?: (error: unknown) => string
}

export async function accionConPermiso<R extends { ok: boolean }>(
  permiso: Permiso,
  fn: (client: PoolClient, usuarioId: string) => Promise<R>,
  opciones: OpcionesAccion
): Promise<R | ErrorAccion> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    return await conTransaccion<R | ErrorAccion>(async (client) => {
      if (!(await comprobarPermiso(client, permiso))) {
        return { ok: false, error: opciones.errorSinPermiso ?? ERROR_SIN_PERMISO }
      }
      return fn(client, usuarioId)
    }, usuarioId)
  } catch (error) {
    console.error(opciones.contexto, datosSeguros(error))
    return { ok: false, error: opciones.traducirError?.(error) ?? traducirErrorBD(error, opciones.errorGenerico ?? ERROR_GENERICO) }
  }
}

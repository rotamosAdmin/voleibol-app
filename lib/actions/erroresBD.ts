/**
 * Errores de base de datos que llegan al usuario (techdebt #894).
 *
 * El `message` de un error de `pg` incluye nombres de tablas y restricciones
 * y, a veces, valores (`Key (email)=(ana@…) already exists`): nunca se
 * muestra ni se registra tal cual. `traducirErrorBD` devuelve un texto en
 * castellano y `datosSeguros` lo único que puede ir a los logs.
 */

export const ERROR_GENERICO = 'No se han podido guardar los cambios. Inténtalo de nuevo.'
export const ERROR_SESION_CADUCADA = 'Tu sesión ha caducado. Vuelve a iniciar sesión.'
export const ERROR_SIN_PERMISO = 'No tienes permiso para hacer esto.'

/**
 * Error con un mensaje pensado para la persona que usa la app («Configura
 * … en Temporadas», «Esa temporada está cerrada»). Una acción lo lanza dentro
 * de la transacción para abortarla y `traducirErrorBD` lo deja pasar tal cual;
 * cualquier otro `Error` (sin código de Postgres) sale como mensaje genérico.
 */
export class ErrorDeNegocio extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ErrorDeNegocio'
  }
}

type ErrorConCodigo = { code?: unknown; message?: unknown; constraint?: unknown }

function comoErrorConCodigo(error: unknown): ErrorConCodigo {
  return typeof error === 'object' && error !== null ? (error as ErrorConCodigo) : {}
}

/** Código SQLSTATE de cinco caracteres, o `null` si el error no viene de Postgres. */
function codigoSqlstate(error: unknown): string | null {
  const { code } = comoErrorConCodigo(error)
  return typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) ? code : null
}

/**
 * `raise exception` de una función SQL nuestra: SQLSTATE `P0001`, o `23514` /
 * `42501` puestos a mano (`using errcode`). Se distingue de una restricción
 * `check` de verdad porque esta trae el nombre de la restricción (`constraint`).
 */
function esRaisePropio(error: unknown): boolean {
  const { code, message, constraint } = comoErrorConCodigo(error)
  if (typeof message !== 'string' || !message.trim()) return false
  return code === 'P0001' || ((code === '23514' || code === '42501') && !constraint)
}

/**
 * Mensaje para la pantalla. Traduce los códigos de integridad más comunes,
 * deja pasar el texto de los `ErrorDeNegocio` y de los `raise exception`
 * propios (los escribimos nosotros, p. ej. «No se puede reasignar un
 * entrenamiento cancelado») y para cualquier otra cosa devuelve `generico`.
 */
export function traducirErrorBD(error: unknown, generico: string = ERROR_GENERICO): string {
  if (error instanceof ErrorDeNegocio) return error.message
  if (esRaisePropio(error)) return (error as Error).message
  switch (codigoSqlstate(error)) {
    case '23505':
      return 'Ya existe un registro con esos datos.'
    case '23503':
      return 'No se puede completar porque hay datos relacionados. Revisa los elementos asociados.'
    case '23514':
    case '22P02':
    case '22003':
      return 'Alguno de los datos no es válido.'
    case '23502':
      return 'Falta algún dato obligatorio.'
    case '40001':
    case '40P01':
      return 'Otra persona estaba cambiando lo mismo. Inténtalo de nuevo.'
    default:
      return generico
  }
}

/**
 * Lo único de un error que se puede registrar: tipo, código y nombre de la
 * restricción. Nunca `message`, `detail`, `where` ni los parámetros de la
 * consulta, que pueden llevar datos personales (los logs de Vercel están
 * fuera de la app, `compliance/05`).
 */
export function datosSeguros(error: unknown): { tipo: string; codigo?: string; restriccion?: string } {
  const { constraint } = comoErrorConCodigo(error)
  return {
    tipo: error instanceof Error ? error.name : typeof error,
    codigo: codigoSqlstate(error) ?? undefined,
    restriccion: typeof constraint === 'string' ? constraint : undefined,
  }
}

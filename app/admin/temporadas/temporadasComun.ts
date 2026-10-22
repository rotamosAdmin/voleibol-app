export type ResultadoTemporadas = { ok: true } | { ok: false; error: string }

export const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

/** Error para el usuario que deshace la transacción (organizadores de la #750) y se devuelve tal cual. */
export class ErrorValidacion extends Error {}

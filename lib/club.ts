import { conTransaccion } from './db/conTransaccion'

export type Club = {
  nombre: string
}

/**
 * Club único de la app (issue #240/#241, Fase 0 de la #239 — todavía sin
 * multi-tenant real, siempre hay exactamente una fila en `clubes`). Análoga
 * en estilo a obtenerUsuarioActual() (lib/auth/sesion.ts), pero sin sesión.
 */
export async function obtenerClubActual(): Promise<Club> {
  return conTransaccion(async (client) => {
    const { rows } = await client.query<{ nombre: string }>('select nombre from clubes limit 1')
    return { nombre: rows[0].nombre }
  })
}

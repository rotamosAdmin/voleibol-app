import type { PoolClient } from 'pg'

export type ResultadoPersonas = { ok: true } | { ok: false; error: string }

// Feature #581: también una secretaria (`gestionarPersonas`), salvo sobre
// un admin u otra secretaria (`comprobarPermisoSobrePersonas`).
export const ERROR_NO_ADMIN = 'No tienes permiso para hacer esto.'

export async function esLaPersonaActual(client: PoolClient, personaId: string): Promise<boolean> {
  const { rows } = await client.query('select 1 from usuarios where id = app_current_user_id() and persona_id = $1', [personaId])
  return rows.length > 0
}

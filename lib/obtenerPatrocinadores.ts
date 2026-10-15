import type { PoolClient } from 'pg'
import { conTransaccionSistema } from './db/conTransaccion'
import type { Patrocinador } from './patrocinadores'

export const SELECT_PATROCINADOR = `select id, nombre, logo_url as "logoUrl", web, descripcion, direccion,
       persona_contacto as "personaContacto", email, telefono, destino_logo as "destinoLogo",
       accion_contacto as "accionContacto", activo, orden
  from patrocinadores`

/** Patrocinadores en su `orden`, con un cliente ya abierto (Server Actions). */
export async function listarPatrocinadores(client: PoolClient, { soloActivos }: { soloActivos: boolean }): Promise<Patrocinador[]> {
  const { rows } = await client.query<Patrocinador>(
    `${SELECT_PATROCINADOR} ${soloActivos ? 'where activo' : ''} order by orden, nombre`
  )
  return rows
}

/**
 * Patrocinadores del club (feature #812), en el orden de Ajustes ›
 * Patrocinadores. `soloActivos` para los puntos de visualización (login,
 * cabecera y footer, #813-#815): sin patrocinadores activos, lista vacía y
 * no se pinta nada. Sin sesión (el login también los muestra), como
 * obtenerClubActual(): no son datos personales del club sino públicos.
 */
export async function obtenerPatrocinadores({ soloActivos }: { soloActivos: boolean }): Promise<Patrocinador[]> {
  return conTransaccionSistema((client) => listarPatrocinadores(client, { soloActivos }))
}

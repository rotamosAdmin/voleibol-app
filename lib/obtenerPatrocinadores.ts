import { cache } from 'react'
import type { PoolClient } from 'pg'
import { conTransaccionSistema } from './db/conTransaccion'
import { barajarPatrocinadores, type Patrocinador } from './patrocinadores'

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

/** «Orden aleatorio» de Ajustes › Patrocinadores (feature #819), con un cliente ya abierto. */
export async function leerOrdenAleatorioPatrocinadores(client: PoolClient): Promise<boolean> {
  const { rows } = await client.query<{ aleatorio: boolean }>(
    `select patrocinadores_orden_aleatorio as aleatorio from clubes limit 1`
  )
  return rows[0]?.aleatorio ?? false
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

/** Lista de Ajustes › Patrocinadores (en su orden) y su «Orden aleatorio» (feature #819). */
export async function obtenerAjustesPatrocinadores(): Promise<{ patrocinadores: Patrocinador[]; ordenAleatorio: boolean }> {
  return conTransaccionSistema(async (client) => ({
    patrocinadores: await listarPatrocinadores(client, { soloActivos: false }),
    ordenAleatorio: await leerOrdenAleatorioPatrocinadores(client),
  }))
}

/**
 * Patrocinadores activos tal como los muestran el login, la cabecera y el
 * pie (#813-#815): en su `orden`, o barajados en cada petición con «Orden
 * aleatorio» (feature #819). Quien lo llame debe hacer antes `await
 * connection()`, fuera de su try/catch (si se captura, Next no se entera):
 * sin ello, el login (sin cookies ni sesión) se prerenderiza y el orden
 * «aleatorio» quedaría congelado hasta la siguiente revalidación.
 * `cache()` (techdebt #899): la cabecera y el pie de una misma página hacen
 * una sola lectura y muestran el mismo orden.
 */
export const obtenerPatrocinadoresAMostrar = cache(async (): Promise<Patrocinador[]> => {
  const { patrocinadores, ordenAleatorio } = await conTransaccionSistema(async (client) => ({
    patrocinadores: await listarPatrocinadores(client, { soloActivos: true }),
    ordenAleatorio: await leerOrdenAleatorioPatrocinadores(client),
  }))
  return ordenAleatorio ? barajarPatrocinadores(patrocinadores) : patrocinadores
})

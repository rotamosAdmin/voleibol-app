import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { conTransaccionPropietario } from './conTransaccionPropietario'

// Apoyo de los tests de RLS por fases (techdebt #892): ejecutar como un
// usuario sin dejar rastro y un admin de otro club para el aislamiento.

class Deshacer extends Error {
  constructor(public resultado: unknown) {
    super('deshacer')
  }
}

/** Ejecuta `fn` como `usuarioId` (código de la app, sujeto a RLS) y deshace la transacción al terminar. */
export async function comoUsuarioSinConfirmar<T>(usuarioId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  try {
    await conTransaccion(async (client) => {
      throw new Deshacer(await fn(client))
    }, usuarioId)
  } catch (error) {
    if (error instanceof Deshacer) return error.resultado as T
    throw error
  }
  throw new Error('inalcanzable')
}

/** Filas que `usuarioId` ve de `consulta` (sin confirmar nada). */
export async function filasVisibles(usuarioId: string, consulta: string, parametros: unknown[]): Promise<number> {
  return comoUsuarioSinConfirmar(usuarioId, async (client) => (await client.query(consulta, parametros)).rowCount ?? 0)
}

/**
 * Club ajeno con su admin. Crearlo después de los usuarios del club propio:
 * `club_unico_id()` (DEFAULT de varias columnas) es `select id from clubes
 * limit 1`, sin orden (ver rlsReal.test.ts). `borrar()` lo deja todo como
 * estaba, auditoría incluida.
 */
export async function crearClubAjenoConAdmin(): Promise<{ clubId: string; adminId: string; borrar: () => Promise<void> }> {
  const { clubId, adminId } = await conTransaccionPropietario(async (client) => {
    const clubId = (
      await client.query<{ id: string }>('insert into clubes (nombre, nombre_corto) values ($1, $1) returning id', [`Club RLS ajeno ${randomUUID()}`])
    ).rows[0].id
    const personaId = (
      await client.query<{ id: string }>(`insert into personas (nombre_pila, primer_apellido, club_id) values ($1, '', $2) returning id`, [
        `RLS admin club ajeno ${randomUUID()}`,
        clubId,
      ])
    ).rows[0].id
    const adminId = (
      await client.query<{ id: string }>('insert into usuarios (persona_id, email) values ($1, $2) returning id', [
        personaId,
        `rls-admin-ajeno-${randomUUID()}@test.local`,
      ])
    ).rows[0].id
    await client.query("insert into persona_roles (persona_id, rol, club_id) values ($1, 'admin', $2)", [personaId, clubId])
    return { clubId, adminId }
  })

  return {
    clubId,
    adminId,
    borrar: () =>
      conTransaccionPropietario(async (client) => {
        await client.query('delete from usuarios where persona_id in (select id from personas where club_id = $1)', [clubId])
        const { rows } = await client.query<{ id: string }>('select id from personas where club_id = $1', [clubId])
        await client.query('delete from personas where club_id = $1', [clubId])
        await client.query('delete from auditoria_datos_personales where persona_id = any($1::uuid[])', [rows.map((p) => p.id)])
        await client.query('delete from clubes where id = $1', [clubId])
        await client.query('delete from auditoria_datos_personales where club_id = $1', [clubId])
      }),
  }
}

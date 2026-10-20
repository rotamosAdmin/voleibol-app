import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { construirFechaHora, sumarDias } from '@/lib/zonaHoraria'
import { zonaClubDe } from '@/lib/club'
import { LIMITE_CONTENIDO_MENSAJE } from '@/lib/entrenador/limiteMensaje'

export type EquipoEntrenador = { id: string; nombre: string }

export type MensajeVigenteEquipo = {
  id: string
  titulo: string
  contenido: string
  expiraEn: string | null
}

/** Equipos donde el usuario que llama es entrenador principal o secundario. */
export async function obtenerEquiposEntrenador(usuarioId: string): Promise<EquipoEntrenador[]> {
  return conTransaccion(async (client) => {
    const { rows } = await client.query(
      `select id, nombre
         from equipos
        where entrenador_principal_id = $1 or entrenador_secundario_id = $1
        order by nombre`,
      [usuarioId]
    )
    return rows.map((r) => ({ id: r.id, nombre: r.nombre }))
  }, usuarioId)
}

async function comprobarEsEntrenadorDelEquipo(client: PoolClient, usuarioId: string, equipoId: string): Promise<boolean> {
  const { rows } = await client.query(
    `select 1 from equipos
      where id = $1 and (entrenador_principal_id = $2 or entrenador_secundario_id = $2)`,
    [equipoId, usuarioId]
  )
  return rows.length > 0
}

/**
 * Mensaje vigente del equipo (mismo criterio de vigencia que
 * `obtenerMensajeEntrenadorDeportista`), para precargar el formulario de
 * edición — issue #440. `null` si no hay ninguno o si el usuario no es
 * entrenador de ese equipo.
 *
 * Desde la issue #507 (modelo N:M), un equipo tiene como mucho una fila en
 * `mensajes_equipo_destinatarios` (PK = equipo_id): el filtro de vigencia
 * sigue haciendo falta porque esa fila puede apuntar a un mensaje ya
 * expirado que todavía no se ha sustituido.
 */
export async function obtenerMensajeVigenteEquipo(usuarioId: string, equipoId: string): Promise<MensajeVigenteEquipo | null> {
  return conTransaccion(async (client) => {
    if (!(await comprobarEsEntrenadorDelEquipo(client, usuarioId, equipoId))) return null

    const { rows } = await client.query(
      `select m.id, m.titulo, m.contenido, m.expira_en
         from mensajes_equipo_destinatarios d
         join mensajes_equipo m on m.id = d.mensaje_id
        where d.equipo_id = $1
          and m.publicado_en <= now()
          and (m.expira_en is null or m.expira_en > now())`,
      [equipoId]
    )
    if (rows.length === 0) return null

    const m = rows[0]
    return { id: m.id, titulo: m.titulo, contenido: m.contenido, expiraEn: m.expira_en }
  }, usuarioId)
}

export type ResultadoGuardarMensajeEquipo = { ok: true; id: string } | { ok: false; error: string }

/** Comunicado vigente de uno o varios equipos del entrenador, con sus destinatarios (solo los equipos de este entrenador). */
export type ComunicadoVigenteEntrenador = MensajeVigenteEquipo & {
  publicadoEn: string
  equipoIds: string[]
}

/**
 * Comunicados vigentes de todos los equipos del entrenador, del más
 * reciente al más antiguo (issue #527) — datos de la tarjeta "Mensaje del
 * entrenador" del nuevo dashboard, que muestra el más reciente con "Todos
 * los equipos" y el del equipo elegido en su selector. Mismo criterio de
 * vigencia que `obtenerMensajeVigenteEquipo`. Como `equipo_id` es la PK de
 * `mensajes_equipo_destinatarios`, cada equipo aparece como mucho en un
 * comunicado.
 */
export async function obtenerComunicadosVigentesEntrenador(usuarioId: string): Promise<ComunicadoVigenteEntrenador[]> {
  return conTransaccion(async (client) => {
    const { rows } = await client.query(
      `select m.id, m.titulo, m.contenido, m.publicado_en, m.expira_en,
              array_agg(d.equipo_id order by e.nombre) as equipo_ids
         from mensajes_equipo_destinatarios d
         join mensajes_equipo m on m.id = d.mensaje_id
         join equipos e on e.id = d.equipo_id
        where (e.entrenador_principal_id = $1 or e.entrenador_secundario_id = $1)
          and m.publicado_en <= now()
          and (m.expira_en is null or m.expira_en > now())
        group by m.id
        order by m.publicado_en desc`,
      [usuarioId]
    )
    return rows.map((m) => ({
      id: m.id,
      titulo: m.titulo,
      contenido: m.contenido,
      publicadoEn: new Date(m.publicado_en).toISOString(),
      expiraEn: m.expira_en ? new Date(m.expira_en).toISOString() : null,
      equipoIds: m.equipo_ids,
    }))
  }, usuarioId)
}

/**
 * Crea o actualiza el mensaje vigente de un equipo (issue #440). Desde la
 * issue #527 es el caso de un único destinatario de `guardarMensajeEquipos`
 * — mismo comportamiento que antes, ver ahí.
 */
export async function guardarMensajeEquipo(
  usuarioId: string,
  datos: { equipoId: string; titulo: string; contenido: string; expiraFecha: string | null }
): Promise<ResultadoGuardarMensajeEquipo> {
  const { equipoId, ...resto } = datos
  return guardarMensajeEquipos(usuarioId, { equipoIds: [equipoId], ...resto })
}

/**
 * Publica un comunicado para uno o varios equipos del entrenador (issue
 * #527: "Todos los equipos" o "Uno o varios equipos"). Sin histórico
 * (issue #440): sustituye el comunicado anterior de cada equipo elegido.
 *
 * Generaliza la regla de la issue #507 a varios destinatarios:
 * - Si los equipos elegidos son exactamente los destinatarios del mismo
 *   comunicado vigente, se actualiza en el sitio (con un equipo, el caso
 *   "no compartido" de siempre).
 * - Si no, cada equipo elegido se desvincula de su comunicado anterior
 *   (liberando su fila en `mensajes_equipo_destinatarios`, PK `equipo_id`),
 *   los que quedan sin ningún destinatario se borran por huérfanos, y se
 *   inserta uno nuevo para todos los elegidos. Los equipos no elegidos
 *   conservan intacto su comunicado, aunque lo compartieran con alguno de
 *   los elegidos.
 *
 * `expiraFecha` llega como fecha (`YYYY-MM-DD`, "vigente hasta el final de
 * ese día") — se convierte con `construirFechaHora` al inicio exclusivo del
 * día siguiente en la zona del club (regla de CLAUDE.md sobre rangos de
 * fecha), no a `23:59:59` de ese mismo día.
 */
export async function guardarMensajeEquipos(
  usuarioId: string,
  datos: { equipoIds: string[]; titulo: string; contenido: string; expiraFecha: string | null }
): Promise<ResultadoGuardarMensajeEquipo> {
  const equipoIds = [...new Set(datos.equipoIds)]
  if (equipoIds.length === 0) return { ok: false, error: 'Elige al menos un equipo destinatario' }
  if (!datos.titulo.trim() || !datos.contenido.trim()) {
    return { ok: false, error: 'El título y el contenido son obligatorios' }
  }
  if (datos.contenido.length > LIMITE_CONTENIDO_MENSAJE) {
    return { ok: false, error: `El contenido no puede superar los ${LIMITE_CONTENIDO_MENSAJE} caracteres` }
  }

  return conTransaccion(async (client) => {
    const { rows: propios } = await client.query(
      `select id from equipos
        where id = any($1::uuid[]) and (entrenador_principal_id = $2 or entrenador_secundario_id = $2)`,
      [equipoIds, usuarioId]
    )
    if (propios.length !== equipoIds.length) {
      return { ok: false, error: 'No eres entrenador de este equipo' }
    }

    const expiraEn = datos.expiraFecha ? construirFechaHora(await zonaClubDe(client), sumarDias(datos.expiraFecha, 1), '00:00') : null

    const { rows: vigentes } = await client.query(
      `select d.equipo_id, m.id,
              (select count(*) from mensajes_equipo_destinatarios where mensaje_id = m.id) as num_destinatarios
         from mensajes_equipo_destinatarios d
         join mensajes_equipo m on m.id = d.mensaje_id
        where d.equipo_id = any($1::uuid[])
          and m.publicado_en <= now()
          and (m.expira_en is null or m.expira_en > now())`,
      [equipoIds]
    )

    const mismoComunicado =
      vigentes.length === equipoIds.length &&
      vigentes.every((v) => v.id === vigentes[0].id) &&
      Number(vigentes[0].num_destinatarios) === equipoIds.length

    if (mismoComunicado) {
      const { rows } = await client.query(
        `update mensajes_equipo
            set titulo = $1, contenido = $2, expira_en = $3
          where id = $4
          returning id`,
        [datos.titulo, datos.contenido, expiraEn, vigentes[0].id]
      )
      return { ok: true, id: rows[0].id }
    }

    const { rows: anteriores } = await client.query(
      `delete from mensajes_equipo_destinatarios where equipo_id = any($1::uuid[]) returning mensaje_id`,
      [equipoIds]
    )
    if (anteriores.length > 0) {
      await client.query(
        `delete from mensajes_equipo m
          where m.id = any($1::uuid[])
            and not exists (select 1 from mensajes_equipo_destinatarios d where d.mensaje_id = m.id)`,
        [anteriores.map((a) => a.mensaje_id)]
      )
    }

    const { rows } = await client.query(
      `insert into mensajes_equipo (entrenador_id, titulo, contenido, expira_en)
       values ($1, $2, $3, $4)
       returning id`,
      [usuarioId, datos.titulo, datos.contenido, expiraEn]
    )
    const mensajeId = rows[0].id

    await client.query(
      `insert into mensajes_equipo_destinatarios (equipo_id, mensaje_id)
       select unnest($1::uuid[]), $2`,
      [equipoIds, mensajeId]
    )

    return { ok: true, id: mensajeId }
  }, usuarioId)
}

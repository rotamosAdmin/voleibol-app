import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { construirFechaHora, sumarDias } from '@/lib/zonaHoraria'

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

/**
 * Crea o actualiza el mensaje vigente del equipo (issue #440). Sin
 * histórico todavía (decisión explícita de la issue): si ya hay un mensaje
 * vigente y no está compartido con ningún otro equipo, esta llamada lo
 * actualiza en el sitio en vez de insertar uno nuevo y dejar el anterior
 * huérfano; en cualquier otro caso, inserta uno.
 *
 * Desde la issue #507 (modelo N:M): "actualizar en el sitio" solo es seguro
 * cuando el mensaje vigente no tiene más destinatarios que este equipo — si
 * lo compartiera con otro equipo (publicación multiequipo, todavía sin UI
 * pero ya soportada por el modelo), mutar su contenido cambiaría también lo
 * que ve ese otro equipo, rompiendo el aislamiento por equipo acordado. Por
 * eso, si el vigente está compartido, este equipo se desvincula de él
 * (liberando su fila en `mensajes_equipo_destinatarios`, la PK es
 * `equipo_id`) y se inserta un mensaje nuevo solo para él; si el vigente ya
 * no tiene ningún destinatario tras desvincularlo (no estaba compartido, o
 * ya no había ninguno vigente), se borra por huérfano — mismo criterio "sin
 * histórico". Esto no toca el mensaje vigente de ningún otro equipo, aunque
 * lo compartiera con el anterior de este.
 *
 * `expiraFecha` llega como fecha (`YYYY-MM-DD`, "vigente hasta el final de
 * ese día") desde el formulario — se convierte con `construirFechaHora` al
 * inicio exclusivo del día siguiente en la zona del club (mismo criterio
 * obligatorio que cualquier límite de rango sobre una columna timestamptz,
 * ver CLAUDE.md), no a `23:59:59` de ese mismo día.
 */
export async function guardarMensajeEquipo(
  usuarioId: string,
  datos: { equipoId: string; titulo: string; contenido: string; expiraFecha: string | null }
): Promise<ResultadoGuardarMensajeEquipo> {
  return conTransaccion(async (client) => {
    if (!(await comprobarEsEntrenadorDelEquipo(client, usuarioId, datos.equipoId))) {
      return { ok: false, error: 'No eres entrenador de este equipo' }
    }

    const expiraEn = datos.expiraFecha ? construirFechaHora(sumarDias(datos.expiraFecha, 1), '00:00') : null

    const { rows: vigente } = await client.query(
      `select m.id,
              (select count(*) from mensajes_equipo_destinatarios where mensaje_id = m.id) as num_destinatarios
         from mensajes_equipo_destinatarios d
         join mensajes_equipo m on m.id = d.mensaje_id
        where d.equipo_id = $1
          and m.publicado_en <= now()
          and (m.expira_en is null or m.expira_en > now())`,
      [datos.equipoId]
    )

    if (vigente.length > 0 && Number(vigente[0].num_destinatarios) === 1) {
      const { rows } = await client.query(
        `update mensajes_equipo
            set titulo = $1, contenido = $2, expira_en = $3
          where id = $4
          returning id`,
        [datos.titulo, datos.contenido, expiraEn, vigente[0].id]
      )
      return { ok: true, id: rows[0].id }
    }

    const { rows: anterior } = await client.query(
      `delete from mensajes_equipo_destinatarios where equipo_id = $1 returning mensaje_id`,
      [datos.equipoId]
    )
    if (anterior.length > 0) {
      await client.query(
        `delete from mensajes_equipo
          where id = $1
            and not exists (select 1 from mensajes_equipo_destinatarios where mensaje_id = $1)`,
        [anterior[0].mensaje_id]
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
      `insert into mensajes_equipo_destinatarios (equipo_id, mensaje_id) values ($1, $2)`,
      [datos.equipoId, mensajeId]
    )

    return { ok: true, id: mensajeId }
  }, usuarioId)
}

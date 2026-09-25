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
 */
export async function obtenerMensajeVigenteEquipo(usuarioId: string, equipoId: string): Promise<MensajeVigenteEquipo | null> {
  return conTransaccion(async (client) => {
    if (!(await comprobarEsEntrenadorDelEquipo(client, usuarioId, equipoId))) return null

    const { rows } = await client.query(
      `select id, titulo, contenido, expira_en
         from mensajes_equipo
        where equipo_id = $1
          and activo = true
          and publicado_en <= now()
          and (expira_en is null or expira_en > now())
        order by publicado_en desc
        limit 1`,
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
 * vigente, esta llamada lo actualiza en el sitio en vez de insertar uno
 * nuevo y dejar el anterior huérfano con `activo = true`; si no hay
 * ninguno, inserta uno.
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
      `select id from mensajes_equipo
        where equipo_id = $1
          and activo = true
          and publicado_en <= now()
          and (expira_en is null or expira_en > now())
        order by publicado_en desc
        limit 1`,
      [datos.equipoId]
    )

    if (vigente.length > 0) {
      const { rows } = await client.query(
        `update mensajes_equipo
            set titulo = $1, contenido = $2, expira_en = $3
          where id = $4
          returning id`,
        [datos.titulo, datos.contenido, expiraEn, vigente[0].id]
      )
      return { ok: true, id: rows[0].id }
    }

    const { rows } = await client.query(
      `insert into mensajes_equipo (equipo_id, entrenador_id, titulo, contenido, expira_en)
       values ($1, $2, $3, $4, $5)
       returning id`,
      [datos.equipoId, usuarioId, datos.titulo, datos.contenido, expiraEn]
    )
    return { ok: true, id: rows[0].id }
  }, usuarioId)
}

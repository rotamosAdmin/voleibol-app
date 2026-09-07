'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { notificarIncidencia } from '@/lib/notificarIncidencia'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'

export type ContextoIncidencia = { titulo: string; lugar: string }
export type CanchaIncidencia = { id: string; nombre: string }
export type PabellonIncidencia = { id: string; nombre: string; canchas: CanchaIncidencia[] }

async function usuarioActual(): Promise<string | null> {
  const supabase = await crearClienteSupabaseServidor()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user?.id ?? null
}

export async function cargarContextoIncidencia(
  sesionId: string | null,
  partidoId: string | null
): Promise<{ contexto: ContextoIncidencia | null; pabellones: PabellonIncidencia[] }> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { contexto: null, pabellones: [] }

  return conTransaccion(async (client) => {
    if (sesionId) {
      const { rows: permiso } = await client.query<{ puede: boolean }>(
        'select puede_reportar_incidencia($1, null) as puede',
        [sesionId]
      )
      if (!permiso[0]?.puede) return { contexto: null, pabellones: [] }

      const { rows } = await client.query<{ equipo_nombre: string; cancha_nombre: string | null; pabellon_nombre: string | null }>(
        `select eq.nombre as equipo_nombre, ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre
         from sesiones s
         join equipos eq on eq.id = s.equipo_id
         left join canchas ca on ca.id = s.cancha_id
         left join pabellones pa on pa.id = ca.pabellon_id
         where s.id = $1`,
        [sesionId]
      )
      const d = rows[0]
      if (!d) return { contexto: null, pabellones: [] }
      return {
        contexto: {
          titulo: d.equipo_nombre ?? 'Entrenamiento',
          lugar: `${d.pabellon_nombre ?? ''}${d.cancha_nombre ? ' · ' + d.cancha_nombre : ''}`,
        },
        pabellones: [],
      }
    }

    if (partidoId) {
      const { rows: permiso } = await client.query<{ puede: boolean }>(
        'select puede_reportar_incidencia(null, $1) as puede',
        [partidoId]
      )
      if (!permiso[0]?.puede) return { contexto: null, pabellones: [] }

      const { rows } = await client.query<{
        rival: string
        equipo_nombre: string
        cancha_nombre: string | null
        pabellon_nombre: string | null
      }>(
        `select p.rival, eq.nombre as equipo_nombre, ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre
         from partidos p
         join equipos eq on eq.id = p.equipo_id
         left join canchas ca on ca.id = p.cancha_id
         left join pabellones pa on pa.id = ca.pabellon_id
         where p.id = $1`,
        [partidoId]
      )
      const d = rows[0]
      if (!d) return { contexto: null, pabellones: [] }
      return {
        contexto: {
          titulo: `${d.equipo_nombre ?? 'Partido'} vs ${d.rival}`,
          lugar: `${d.pabellon_nombre ?? ''}${d.cancha_nombre ? ' · ' + d.cancha_nombre : ''}`,
        },
        pabellones: [],
      }
    }

    const { rows: pabellones } = await client.query<{ id: string; nombre: string }>(
      'select id, nombre from pabellones order by nombre'
    )
    const { rows: canchas } = await client.query<{ id: string; nombre: string; pabellon_id: string }>(
      'select id, nombre, pabellon_id from canchas'
    )
    const listaPabellones: PabellonIncidencia[] = pabellones.map((p) => ({
      id: p.id,
      nombre: p.nombre,
      canchas: canchas.filter((c) => c.pabellon_id === p.id).map((c) => ({ id: c.id, nombre: c.nombre })),
    }))
    return { contexto: null, pabellones: ordenarPabellonesConCanchas(listaPabellones) }
  }, usuarioId)
}

export async function crearIncidencia(datos: {
  sesionId: string | null
  partidoId: string | null
  pabellonId: string | null
  canchaId: string | null
  tipo: string
  descripcion: string | null
  fotoUrl: string | null
  fotoError: string | null
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const nuevaIncidenciaId = await conTransaccion(async (client) => {
      const { rows: permiso } = await client.query<{ puede: boolean }>(
        'select puede_reportar_incidencia($1, $2) as puede',
        [datos.sesionId, datos.partidoId]
      )
      if (!permiso[0]?.puede) throw new Error('No tienes permiso para reportar esta incidencia')

      const { rows } = await client.query<{ id: string }>(
        `insert into incidencias
           (sesion_id, partido_id, pabellon_id, cancha_id, tipo, descripcion, foto_url, foto_error, reportado_por)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         returning id`,
        [
          datos.sesionId,
          datos.partidoId,
          datos.pabellonId,
          datos.canchaId,
          datos.tipo,
          datos.descripcion,
          datos.fotoUrl,
          datos.fotoError,
          usuarioId,
        ]
      )
      return rows[0].id
    }, usuarioId)

    // Avisar al admin por email — no bloquea ni afecta a la confirmación que
    // ve el entrenador, aunque el envío del correo fallara. Ya en el
    // servidor, se llama directamente a notificarIncidencia() en vez de
    // hacer fetch a /api/notificar-incidencia.
    notificarIncidencia(nuevaIncidenciaId).catch(() => {})

    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido enviar la incidencia: ' + (error as Error).message }
  }
}

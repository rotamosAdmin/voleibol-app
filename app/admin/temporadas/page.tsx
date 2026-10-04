import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import TemporadasExplorer, { type Temporada } from './TemporadasExplorer'

export default async function PaginaTemporadas() {
  await exigirPermiso('gestionarDeportivo')
  const usuarioId = await obtenerUsuarioActual()

  const { temporadas, error } = usuarioId
    ? await conTransaccion(async (client) => {
        if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) {
          return { temporadas: [] as Temporada[], error: { message: 'Solo un administrador puede ver esto' } }
        }

        const { rows } = await client.query<Temporada>(
          `select t.id, t.nombre, t.fecha_inicio, t.fecha_fin, t.activa, t.cerrada,
                  coalesce(eq.total, 0)::int as total_equipos
             from temporadas t
             left join lateral (
               select count(*) as total from equipos e where e.temporada_id = t.id
             ) eq on true
            order by t.fecha_inicio desc`
        )

        return { temporadas: rows, error: null as { message: string } | null }
      }, usuarioId)
    : { temporadas: [] as Temporada[], error: null as { message: string } | null }

  return <TemporadasExplorer temporadasIniciales={temporadas} error={error?.message ?? null} />
}

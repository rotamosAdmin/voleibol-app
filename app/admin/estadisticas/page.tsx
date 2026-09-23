import { conTransaccion } from '@/lib/db/conTransaccion'
import { fechaHoyEnZonaClub, construirFechaHora } from '@/lib/zonaHoraria'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import PageHeader from '@/components/ui/PageHeader'
import EstadisticasExplorer, { type FilaEstadistica } from './EstadisticasExplorer'

function sumarDias(fechaISO: string, n: number): string {
  const d = new Date(`${fechaISO}T12:00:00`)
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

function primerDiaDelMes(fechaISO: string) {
  return fechaISO.slice(0, 8) + '01'
}

export default async function PaginaEstadisticas({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string; tipo_liga?: string }>
}) {
  const sp = await searchParams
  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const desde = sp.desde || primerDiaDelMes(hoy)
  const hasta = sp.hasta || hoy
  const tipoLiga = sp.tipo_liga || ''

  const usuarioId = await obtenerUsuarioActual()

  const { datos, error, incidenciasAbiertas, sesionesConTipo, partidosConTipo } = usuarioId
    ? await conTransaccion(async (client) => {
        const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
        if (!adminRows[0]?.es_admin) {
          return {
            datos: [] as FilaEstadistica[],
            error: 'Solo un administrador puede consultar estas estadísticas',
            incidenciasAbiertas: 0,
            sesionesConTipo: [] as { balones_perdidos: number; tipo_liga: string | null }[],
            partidosConTipo: [] as { balones_no_devueltos: number; tipo_liga: string | null }[],
          }
        }

        // Secuencial: un mismo cliente pg no puede ejecutar consultas en
        // paralelo (una sola conexión) — a diferencia de supabase.from(),
        // que sí abría una petición HTTP independiente por consulta.
        const estadisticas = await client.query<FilaEstadistica>(
          `select entrenador_id, nombre,
                  sesiones_esperadas::int as sesiones_esperadas,
                  sesiones_registradas::int as sesiones_registradas,
                  balones_perdidos::int as balones_perdidos,
                  reasignaciones::int as reasignaciones
           from estadisticas_entrenadores($1, $2, $3)`,
          [desde, hasta, tipoLiga || null]
        )
        const incidencias = await client.query<{ total: number }>(
          `select count(*)::int as total from incidencias where estado = 'abierta'`
        )
        const sesiones = await client.query<{ balones_perdidos: number; tipo_liga: string | null }>(
          `select s.balones_perdidos, eq.tipo_liga
           from sesiones s
           join eventos e on e.id = s.evento_id
           join equipos eq on eq.id = e.equipo_id
           where e.fecha_hora >= $1 and e.fecha_hora < $2`,
          [construirFechaHora(desde, '00:00'), construirFechaHora(sumarDias(hasta, 1), '00:00')]
        )
        const partidos = await client.query<{ balones_no_devueltos: number; tipo_liga: string | null }>(
          `select p.balones_no_devueltos, eq.tipo_liga
           from partidos p
           join eventos e on e.id = p.evento_id
           join equipos eq on eq.id = e.equipo_id
           where e.fecha_hora >= $1 and e.fecha_hora < $2`,
          [construirFechaHora(desde, '00:00'), construirFechaHora(sumarDias(hasta, 1), '00:00')]
        )

        return {
          datos: estadisticas.rows,
          error: null as string | null,
          incidenciasAbiertas: incidencias.rows[0]?.total ?? 0,
          sesionesConTipo: sesiones.rows,
          partidosConTipo: partidos.rows,
        }
      }, usuarioId)
    : {
        datos: [] as FilaEstadistica[],
        error: 'No autenticado',
        incidenciasAbiertas: 0,
        sesionesConTipo: [] as { balones_perdidos: number; tipo_liga: string | null }[],
        partidosConTipo: [] as { balones_no_devueltos: number; tipo_liga: string | null }[],
      }

  return (
    <div>
      <PageHeader titulo="Estadísticas" subtitulo="Balones perdidos, cumplimiento de registro y reasignaciones por entrenador" />

      <EstadisticasExplorer
        desde={desde}
        hasta={hasta}
        tipoLiga={tipoLiga}
        error={error}
        datos={datos}
        incidenciasAbiertas={incidenciasAbiertas}
        sesionesConTipo={sesionesConTipo}
        partidosConTipo={partidosConTipo}
      />
    </div>
  )
}

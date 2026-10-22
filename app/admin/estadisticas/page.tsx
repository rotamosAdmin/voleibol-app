import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { fechaHoyEnZonaClub, primerDiaDelMes } from '@/lib/zonaHoraria'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import {
  contarIncidenciasAbiertas,
  obtenerBalonesNoDevueltosPartidos,
  obtenerBalonesPerdidosSesiones,
  obtenerEstadisticasEntrenadores,
  type BalonesNoDevueltosPartido,
  type BalonesPerdidosSesion,
} from '@/lib/estadisticas/estadisticasEntrenadores'
import PageHeader from '@/components/ui/PageHeader'
import EstadisticasExplorer, { type FilaEstadistica } from './EstadisticasExplorer'
import { obtenerZonaClub } from '@/lib/club'

export default async function PaginaEstadisticas({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string; tipo_liga?: string }>
}) {
  // Feature #604: `verEstadisticas`, también el responsable de material.
  await exigirPermiso('verEstadisticas')
  const sp = await searchParams
  const zona = await obtenerZonaClub()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  const desde = sp.desde || primerDiaDelMes(hoy)
  const hasta = sp.hasta || hoy
  const tipoLiga = sp.tipo_liga || ''

  const usuarioId = await obtenerUsuarioActual()

  const { datos, error, incidenciasAbiertas, sesionesConTipo, partidosConTipo } = usuarioId
    ? await conTransaccion(async (client) => {
        if (!(await comprobarPermiso(client, 'verEstadisticas'))) {
          return {
            datos: [] as FilaEstadistica[],
            error: 'Solo un administrador puede consultar estas estadísticas',
            incidenciasAbiertas: 0,
            sesionesConTipo: [] as BalonesPerdidosSesion[],
            partidosConTipo: [] as BalonesNoDevueltosPartido[],
          }
        }

        const datos = await obtenerEstadisticasEntrenadores(client, { desde, hasta, tipoLiga: tipoLiga || null })
        const incidenciasAbiertas = await contarIncidenciasAbiertas(client)
        const sesionesConTipo = await obtenerBalonesPerdidosSesiones(client, { zona, desde, hasta })
        const partidosConTipo = await obtenerBalonesNoDevueltosPartidos(client, { zona, desde, hasta })

        return { datos, error: null as string | null, incidenciasAbiertas, sesionesConTipo, partidosConTipo }
      }, usuarioId)
    : {
        datos: [] as FilaEstadistica[],
        error: 'No autenticado',
        incidenciasAbiertas: 0,
        sesionesConTipo: [] as BalonesPerdidosSesion[],
        partidosConTipo: [] as BalonesNoDevueltosPartido[],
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

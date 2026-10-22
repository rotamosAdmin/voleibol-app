import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { fechaHoyEnZonaClub, primerDiaDelMes } from '@/lib/zonaHoraria'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerTodosLosEntrenadores } from '@/lib/entrenador/listaEntrenadores'
import { obtenerHistorialReasignaciones } from '@/lib/reasignaciones/historialReasignaciones'
import PageHeader from '@/components/ui/PageHeader'
import ReasignacionesExplorer, { type Entrenador, type FilaHistorial } from './ReasignacionesExplorer'
import { obtenerZonaClub } from '@/lib/club'

export default async function PaginaReasignaciones({
  searchParams,
}: {
  searchParams: Promise<{ desde?: string; hasta?: string; entrenador?: string }>
}) {
  await exigirPermiso('gestionarDeportivo')
  const sp = await searchParams
  const zona = await obtenerZonaClub()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
  const desde = sp.desde || primerDiaDelMes(hoy)
  const hasta = sp.hasta || hoy
  const entrenadorFiltro = sp.entrenador || ''

  const usuarioId = await obtenerUsuarioActual()

  const { entrenadores, historial, error } = usuarioId
    ? await conTransaccion(async (client) => {
        if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) {
          return { entrenadores: [] as Entrenador[], historial: [] as FilaHistorial[], error: 'Solo un administrador puede ver el historial de reasignaciones' }
        }

        const entrenadoresRows = await obtenerTodosLosEntrenadores(client)
        const historialRows = await obtenerHistorialReasignaciones(client, { zona, desde, hasta, entrenadorId: entrenadorFiltro || null })

        return { entrenadores: entrenadoresRows, historial: historialRows, error: null as string | null }
      }, usuarioId)
    : { entrenadores: [] as Entrenador[], historial: [] as FilaHistorial[], error: 'No autenticado' }

  return (
    <div>
      <PageHeader titulo="Reasignaciones" subtitulo="Historial de entrenamientos y partidos cedidos a otro entrenador, por periodo" />

      <ReasignacionesExplorer
        desde={desde}
        hasta={hasta}
        entrenadorFiltro={entrenadorFiltro}
        entrenadores={entrenadores}
        historial={historial}
        error={error}
      />
    </div>
  )
}

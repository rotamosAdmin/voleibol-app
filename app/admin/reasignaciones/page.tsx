import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias, primerDiaDelMes } from '@/lib/zonaHoraria'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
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

        const { rows: entrenadoresRows } = await client.query<Entrenador>(
          `select u.id, p.nombre
             from usuarios u
             join personas p on p.id = u.persona_id
             join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
            order by p.nombre`
        )

        const { rows: historialRows } = await client.query<FilaHistorial>(
          `select
             hr.id, hr.fecha_hora,
             eq.nombre as equipo_nombre, (hr.partido_id is not null) as es_partido,
             ant.id as anterior_id, antp.nombre as anterior_nombre,
             nuep.nombre as nuevo_nombre,
             reap.nombre as reasignado_por_nombre
           from historial_reasignaciones hr
           left join equipos eq on eq.id = hr.equipo_id
           left join usuarios ant on ant.id = hr.entrenador_anterior_id
           left join personas antp on antp.id = ant.persona_id
           left join usuarios nue on nue.id = hr.entrenador_nuevo_id
           left join personas nuep on nuep.id = nue.persona_id
           left join usuarios rea on rea.id = hr.reasignado_por
           left join personas reap on reap.id = rea.persona_id
           where hr.fecha_hora >= $1 and hr.fecha_hora < $2
             and ($3::uuid is null or hr.entrenador_anterior_id = $3 or hr.entrenador_nuevo_id = $3)
           order by hr.fecha_hora desc`,
          [construirFechaHora(zona, desde, '00:00'), construirFechaHora(zona, sumarDias(hasta, 1), '00:00'), entrenadorFiltro || null]
        )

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

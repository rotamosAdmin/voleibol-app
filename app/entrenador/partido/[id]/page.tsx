import { redirect, notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import PantallaPartido from './PantallaPartido'

export default async function PaginaPartido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  // Mismo criterio que la policy de SELECT "Entrenador ve sus partidos o
  // admin ve todos" (entrenador_id = app_current_user_id()) — la conexión pg
  // no hereda RLS (techdebt #171), así que se acota aquí explícitamente.
  const partido = await conTransaccion(async (client) => {
    const { rows } = await client.query(
      `select
         p.id, p.rival, p.es_local, p.lugar, p.direccion, p.jornada, p.competicion, p.estado,
         p.balones_entregados, p.todos_devueltos, p.balones_no_devueltos,
         e.fecha_hora, eq.nombre as equipo_nombre, ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre, pa.direccion as pabellon_direccion
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = ca.pabellon_id
       where p.id = $1 and p.entrenador_id = $2`,
      [id, usuarioId]
    )
    return rows[0] ?? null
  }, usuarioId)

  if (!partido) notFound()

  return <PantallaPartido partido={partido as any} />
}

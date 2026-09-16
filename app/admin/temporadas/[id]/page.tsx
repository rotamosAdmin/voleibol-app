import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, CalendarDays, Users, ShieldCheck } from 'lucide-react'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import PageHeader from '@/components/ui/PageHeader'
import StatusBadge from '@/components/ui/StatusBadge'
import InfoBlock, { InfoBlockCampo } from '@/components/ui/InfoBlock'
import EmptyState from '@/components/ui/EmptyState'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import EquiposDeTemporada, { type EquipoDeTemporada } from './EquiposDeTemporada'
import EditarTemporada from './EditarTemporada'

function formatoFechaSolo(fechaISO: string): string {
  const [anio, mes, dia] = fechaISO.split('-')
  return `${dia}/${mes}/${anio}`
}

export default async function PaginaDetalleTemporada({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()

  const { temporada, equipos, totalJugadores, totalEntrenadores } = await conTransaccion(async (client) => {
    const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
    if (!adminRows[0]?.es_admin) {
      return { temporada: null, equipos: [] as EquipoDeTemporada[], totalJugadores: 0, totalEntrenadores: 0 }
    }

    const { rows: temporadaRows } = await client.query(
      'select id, nombre, fecha_inicio, fecha_fin, activa from temporadas where id = $1',
      [id]
    )
    const temporada = temporadaRows[0] ?? null
    if (!temporada) {
      return { temporada: null, equipos: [] as EquipoDeTemporada[], totalJugadores: 0, totalEntrenadores: 0 }
    }

    const { rows: equipos } = await client.query<EquipoDeTemporada>(
      'select id, nombre, categoria, genero from equipos where temporada_id = $1 order by nombre',
      [id]
    )

    const { rows: jugadoresRows } = await client.query<{ total: number }>(
      `select count(distinct ej.persona_id)::int as total
         from equipo_jugadores ej
         join equipos e on e.id = ej.equipo_id
        where e.temporada_id = $1 and ej.fecha_baja is null`,
      [id]
    )

    const { rows: entrenadoresRows } = await client.query<{ total: number }>(
      `select count(distinct entrenador_id)::int as total
         from (
           select entrenador_principal_id as entrenador_id from equipos where temporada_id = $1 and entrenador_principal_id is not null
           union
           select entrenador_secundario_id as entrenador_id from equipos where temporada_id = $1 and entrenador_secundario_id is not null
         ) entrenadores`,
      [id]
    )

    return {
      temporada,
      equipos,
      totalJugadores: jugadoresRows[0]?.total ?? 0,
      totalEntrenadores: entrenadoresRows[0]?.total ?? 0,
    }
  }, usuarioId)

  if (!temporada) notFound()

  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin/temporadas" className="flex w-fit items-center gap-1.5 font-body text-sm text-text-secondary hover:text-ink">
        <ArrowLeft size={16} aria-hidden="true" />
        Volver a temporadas
      </Link>

      <PageHeader
        titulo={temporada.nombre}
        icono={<CalendarDays size={28} className="text-club" aria-hidden="true" />}
        contenidoInferior={
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-sm font-body text-text-secondary">
              {formatoFechaSolo(temporada.fecha_inicio)} – {formatoFechaSolo(temporada.fecha_fin)}
            </span>
            <StatusBadge label={temporada.activa ? 'Activa' : 'Inactiva'} tono={temporada.activa ? 'exito' : 'neutral'} />
          </div>
        }
        acciones={
          <EditarTemporada
            temporada={{
              id: temporada.id,
              nombre: temporada.nombre,
              fecha_inicio: temporada.fecha_inicio,
              fecha_fin: temporada.fecha_fin,
            }}
          />
        }
      />

      <InfoBlock icono={<ShieldCheck size={18} aria-hidden="true" />} titulo="Resumen" columnas={2}>
        <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Equipos">
          {equipos.length}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<Users size={16} aria-hidden="true" />} etiqueta="Jugadores">
          {totalJugadores}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<Users size={16} aria-hidden="true" />} etiqueta="Entrenadores">
          {totalEntrenadores}
        </InfoBlockCampo>
      </InfoBlock>

      <InfoBlock icono={<VolleyballIcon size={18} />} titulo="Equipos de la temporada">
        {equipos.length === 0 ? (
          <EmptyState
            compacta
            icono={<VolleyballIcon size={32} className="text-club" />}
            titulo="Sin equipos"
            descripcion="Todavía no hay ningún equipo vinculado a esta temporada."
          />
        ) : (
          <EquiposDeTemporada equipos={equipos} />
        )}
      </InfoBlock>
    </div>
  )
}

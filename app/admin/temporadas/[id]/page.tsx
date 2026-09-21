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
import PartidosDeTemporada, { type PartidoRow, type EquipoOpcion, type EntrenadorOpcion, type PabellonOpcion } from './PartidosDeTemporada'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'

function formatoFechaSolo(fechaISO: string): string {
  const [anio, mes, dia] = fechaISO.split('-')
  return `${dia}/${mes}/${anio}`
}

export default async function PaginaDetalleTemporada({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()

  const { temporada, equipos, totalJugadores, totalEntrenadores, partidos, equipoOpciones, entrenadores, pabellones } = await conTransaccion(async (client) => {
    const vacio = {
      temporada: null,
      equipos: [] as EquipoDeTemporada[],
      totalJugadores: 0,
      totalEntrenadores: 0,
      partidos: [] as PartidoRow[],
      equipoOpciones: [] as EquipoOpcion[],
      entrenadores: [] as EntrenadorOpcion[],
      pabellones: [] as PabellonOpcion[],
    }

    const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
    if (!adminRows[0]?.es_admin) return vacio

    const { rows: temporadaRows } = await client.query(
      'select id, nombre, fecha_inicio, fecha_fin, activa from temporadas where id = $1',
      [id]
    )
    const temporada = temporadaRows[0] ?? null
    if (!temporada) return vacio

    const { rows: equiposRows } = await client.query<EquipoDeTemporada & { entrenador_principal_id: string | null }>(
      'select id, nombre, categoria, genero, entrenador_principal_id from equipos where temporada_id = $1 order by nombre',
      [id]
    )
    const equipos = equiposRows
    const equipoOpciones: EquipoOpcion[] = equiposRows.map((e) => ({
      id: e.id,
      nombre: e.nombre,
      entrenadorPrincipalId: e.entrenador_principal_id,
    }))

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

    const { rows: partidosRows } = await client.query<{
      id: string
      rival: string
      entrenador_id: string | null
      es_local: boolean
      lugar: string | null
      jornada: string | null
      competicion: string | null
      estado: string
      equipo_id: string
      fecha_hora: string
      cancha_id: string | null
      equipo_nombre: string
      cancha_nombre: string | null
      pabellon_nombre: string | null
      entrenador_nombre: string | null
    }>(
      `select
         p.id, p.rival, p.entrenador_id, p.es_local, p.lugar, p.jornada, p.competicion, p.estado,
         e.equipo_id, e.fecha_hora, e.cancha_id,
         eq.nombre as equipo_nombre,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre,
         perp.nombre as entrenador_nombre
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = ca.pabellon_id
       left join usuarios pe on pe.id = p.entrenador_id
       left join personas perp on perp.id = pe.persona_id
      where eq.temporada_id = $1
      order by e.fecha_hora desc`,
      [id]
    )
    const partidos: PartidoRow[] = partidosRows.map((p) => ({
      id: p.id,
      equipoId: p.equipo_id,
      equipoNombre: p.equipo_nombre,
      rival: p.rival,
      fechaHora: p.fecha_hora,
      esLocal: p.es_local,
      canchaId: p.cancha_id,
      canchaNombre: p.cancha_nombre,
      pabellonNombre: p.pabellon_nombre,
      lugar: p.lugar,
      jornada: p.jornada,
      competicion: p.competicion,
      entrenadorId: p.entrenador_id,
      entrenadorNombre: p.entrenador_nombre,
      estado: p.estado,
    }))

    const { rows: entrenadoresListaRows } = await client.query<EntrenadorOpcion>(
      `select u.id, p.nombre
         from usuarios u
         join personas p on p.id = u.persona_id
         join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
        where u.activo = true
        order by p.nombre`
    )

    const { rows: pabellonesRows } = await client.query<{ id: string; nombre: string }>('select id, nombre from pabellones order by nombre')
    const { rows: canchasRows } = await client.query<{ id: string; nombre: string; pabellon_id: string }>('select id, nombre, pabellon_id from canchas')
    const pabellones: PabellonOpcion[] = ordenarPabellonesConCanchas(
      pabellonesRows.map((p) => ({ ...p, canchas: canchasRows.filter((c) => c.pabellon_id === p.id) }))
    )

    return {
      temporada,
      equipos,
      totalJugadores: jugadoresRows[0]?.total ?? 0,
      totalEntrenadores: entrenadoresRows[0]?.total ?? 0,
      partidos,
      equipoOpciones,
      entrenadores: entrenadoresListaRows,
      pabellones,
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

      <PartidosDeTemporada partidos={partidos} equipos={equipoOpciones} entrenadores={entrenadores} pabellones={pabellones} />
    </div>
  )
}

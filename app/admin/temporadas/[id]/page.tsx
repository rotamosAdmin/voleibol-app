import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, CalendarDays, Users, ShieldCheck } from 'lucide-react'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import PageHeader from '@/components/ui/PageHeader'
import StatusBadge from '@/components/ui/StatusBadge'
import InfoBlock, { InfoBlockCampo } from '@/components/ui/InfoBlock'
import EmptyState from '@/components/ui/EmptyState'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import EquiposDeTemporada, { type EquipoDeTemporada } from './EquiposDeTemporada'
import EditarTemporada from './EditarTemporada'
import CerrarTemporada from './CerrarTemporada'
import PartidosDeTemporada, { type PartidoRow, type EquipoOpcion, type EntrenadorOpcion, type PabellonOpcion } from './PartidosDeTemporada'
import CompeticionesDeTemporada, {
  type CompeticionRow,
  type ProveedorOpcion,
  type CatalogoOpcion,
  type ClasificacionRow,
} from './CompeticionesDeTemporada'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'

function formatoFechaSolo(fechaISO: string): string {
  const [anio, mes, dia] = fechaISO.split('-')
  return `${dia}/${mes}/${anio}`
}

export default async function PaginaDetalleTemporada({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermiso('gestionarDeportivo')
  const { id } = await params
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()

  const {
    temporada,
    equipos,
    totalDeportistas,
    totalEntrenadores,
    partidos,
    equipoOpciones,
    entrenadores,
    pabellones,
    competiciones,
    clasificaciones,
    proveedores,
    catalogo,
  } = await conTransaccion(async (client) => {
    const vacio = {
      temporada: null,
      equipos: [] as EquipoDeTemporada[],
      totalDeportistas: 0,
      totalEntrenadores: 0,
      partidos: [] as PartidoRow[],
      equipoOpciones: [] as EquipoOpcion[],
      entrenadores: [] as EntrenadorOpcion[],
      pabellones: [] as PabellonOpcion[],
      competiciones: [] as CompeticionRow[],
      clasificaciones: [] as ClasificacionRow[],
      proveedores: [] as ProveedorOpcion[],
      catalogo: [] as CatalogoOpcion[],
    }

    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return vacio

    const { rows: temporadaRows } = await client.query(
      'select id, nombre, fecha_inicio, fecha_fin, activa, cerrada from temporadas where id = $1',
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

    const { rows: deportistasRows } = await client.query<{ total: number }>(
      `select count(distinct ej.persona_id)::int as total
         from equipo_deportistas ej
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
      direccion: string | null
      jornada: string | null
      competicion: string | null
      estado: string
      equipo_id: string
      fecha_hora: string
      fecha_por_confirmar: boolean
      cancha_id: string | null
      equipo_nombre: string
      cancha_nombre: string | null
      pabellon_nombre: string | null
      entrenador_nombre: string | null
    }>(
      `select
         p.id, p.rival, p.entrenador_id, p.es_local, p.lugar, p.direccion, p.jornada, p.competicion, p.estado,
         p.fecha_por_confirmar,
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
      fechaPorConfirmar: p.fecha_por_confirmar,
      esLocal: p.es_local,
      canchaId: p.cancha_id,
      canchaNombre: p.cancha_nombre,
      pabellonNombre: p.pabellon_nombre,
      lugar: p.lugar,
      direccion: p.direccion,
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

    const { rows: competicionesRows } = await client.query<{
      id: string
      equipo_id: string
      equipo_nombre: string
      proveedor_id: string
      proveedor_nombre: string
      proveedor_code: string
      categoria: string | null
      genero: string | null
      division: string | null
      grupo: string | null
      nombre: string | null
      tipo_competicion: string | null
      estado_sync: string
      ultima_sincronizacion_en: string | null
      ultimo_error: string | null
      tiene_partido_finalizado: boolean
    }>(
      `select
         c.id, c.equipo_id, eq.nombre as equipo_nombre,
         c.proveedor_id, pc.nombre as proveedor_nombre, pc.code as proveedor_code,
         c.categoria, c.genero, c.division, c.grupo, c.nombre, c.tipo_competicion,
         c.estado_sync, c.ultima_sincronizacion_en, c.ultimo_error,
         exists(select 1 from partidos p where p.competicion_id = c.id and p.estado = 'finalizado') as tiene_partido_finalizado
       from competiciones c
       join equipos eq on eq.id = c.equipo_id
       join proveedores_competicion pc on pc.id = c.proveedor_id
      where eq.temporada_id = $1
      order by eq.nombre`,
      [id]
    )
    const competiciones: CompeticionRow[] = competicionesRows.map((c) => ({
      id: c.id,
      equipoId: c.equipo_id,
      equipoNombre: c.equipo_nombre,
      proveedorId: c.proveedor_id,
      proveedorNombre: c.proveedor_nombre,
      proveedorCode: c.proveedor_code,
      categoria: c.categoria,
      genero: c.genero,
      division: c.division,
      grupo: c.grupo,
      nombre: c.nombre,
      tipoCompeticion: c.tipo_competicion,
      estadoSync: c.estado_sync,
      ultimaSincronizacionEn: c.ultima_sincronizacion_en,
      ultimoError: c.ultimo_error,
      tienePartidoFinalizado: c.tiene_partido_finalizado,
    }))

    const idsCompeticiones = competiciones.map((c) => c.id)
    const { rows: clasificacionesRows } = await client.query<{
      competicion_id: string
      equipo_nombre: string
      equipo_id: string | null
      posicion: number | null
      puntos: number | null
      partidos_jugados: number | null
      partidos_ganados: number | null
      partidos_perdidos: number | null
    }>(
      `select competicion_id, equipo_nombre, equipo_id, posicion, puntos, partidos_jugados, partidos_ganados, partidos_perdidos
         from clasificaciones
        where competicion_id = any($1::uuid[])
        order by competicion_id, posicion`,
      [idsCompeticiones]
    )
    const clasificaciones: ClasificacionRow[] = clasificacionesRows.map((c) => ({
      competicionId: c.competicion_id,
      equipoNombre: c.equipo_nombre,
      equipoId: c.equipo_id,
      posicion: c.posicion,
      puntos: c.puntos,
      partidosJugados: c.partidos_jugados,
      partidosGanados: c.partidos_ganados,
      partidosPerdidos: c.partidos_perdidos,
    }))

    // "Manual" primero (orden estable, no alfabético): es el proveedor
    // seguro por defecto al abrir el formulario de alta — no depende de
    // ningún catálogo ni API externa (issue #359).
    const { rows: proveedores } = await client.query<ProveedorOpcion>(
      `select id, code, nombre, tipo from proveedores_competicion
        where activo = true
        order by (code <> 'manual'), nombre`
    )

    const { rows: catalogoRows } = await client.query<{
      proveedor_id: string
      external_id: string
      temporada_externa: string
      categoria: string | null
      genero: string | null
      division: string | null
      grupo: string | null
      tipo_competicion: string | null
    }>(
      `select proveedor_id, external_id, temporada_externa, categoria, genero, division, grupo, tipo_competicion
         from catalogo_competiciones_proveedor
        order by tipo_competicion, categoria, genero, division, grupo`
    )
    const catalogo: CatalogoOpcion[] = catalogoRows.map((c) => ({
      proveedorId: c.proveedor_id,
      externalId: c.external_id,
      temporadaExterna: c.temporada_externa,
      categoria: c.categoria,
      genero: c.genero,
      division: c.division,
      grupo: c.grupo,
      tipoCompeticion: c.tipo_competicion,
    }))

    return {
      temporada,
      equipos,
      totalDeportistas: deportistasRows[0]?.total ?? 0,
      totalEntrenadores: entrenadoresRows[0]?.total ?? 0,
      partidos,
      equipoOpciones,
      entrenadores: entrenadoresListaRows,
      pabellones,
      competiciones,
      clasificaciones,
      proveedores,
      catalogo,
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
            {temporada.cerrada ? (
              <StatusBadge label="Cerrada" tono="neutral" />
            ) : (
              <StatusBadge label={temporada.activa ? 'Activa' : 'Inactiva'} tono={temporada.activa ? 'exito' : 'neutral'} />
            )}
          </div>
        }
        acciones={
          temporada.cerrada ? undefined : (
            <div className="flex items-center gap-2">
              <EditarTemporada
                temporada={{
                  id: temporada.id,
                  nombre: temporada.nombre,
                  fecha_inicio: temporada.fecha_inicio,
                  fecha_fin: temporada.fecha_fin,
                }}
              />
              <CerrarTemporada temporadaId={temporada.id} temporadaNombre={temporada.nombre} />
            </div>
          )
        }
      />

      <InfoBlock icono={<ShieldCheck size={18} aria-hidden="true" />} titulo="Resumen" columnas={2}>
        <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Equipos">
          {equipos.length}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<Users size={16} aria-hidden="true" />} etiqueta="Deportistas">
          {totalDeportistas}
        </InfoBlockCampo>
        <InfoBlockCampo icono={<Users size={16} aria-hidden="true" />} etiqueta="Entrenadores">
          {totalEntrenadores}
        </InfoBlockCampo>
      </InfoBlock>

      <InfoBlock
        icono={<VolleyballIcon size={18} />}
        titulo="Equipos de la temporada"
        accion={{ label: 'Ver todos', href: `/admin/temporadas/${temporada.id}/equipos` }}
      >
        {equipos.length === 0 ? (
          <EmptyState
            compacta
            icono={<VolleyballIcon size={32} className="text-club" />}
            titulo="Sin equipos"
            descripcion="Todavía no hay ningún equipo vinculado a esta temporada."
          />
        ) : (
          <EquiposDeTemporada equipos={equipos} temporadaId={temporada.id} />
        )}
      </InfoBlock>

      <PartidosDeTemporada
        partidos={partidos}
        equipos={equipoOpciones}
        entrenadores={entrenadores}
        pabellones={pabellones}
        temporadaCerrada={temporada.cerrada}
      />

      <CompeticionesDeTemporada
        temporadaId={temporada.id}
        competiciones={competiciones}
        clasificaciones={clasificaciones}
        equipos={equipoOpciones}
        proveedores={proveedores}
        catalogo={catalogo}
        temporadaCerrada={temporada.cerrada}
      />
    </div>
  )
}

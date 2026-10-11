import { notFound } from 'next/navigation'
import { Users, ShieldCheck } from 'lucide-react'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import InfoBlock, { InfoBlockCampo } from '@/components/ui/InfoBlock'
import EmptyState from '@/components/ui/EmptyState'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import type { TemporadaResumen } from '@/lib/temporadas/datosTemporada'
import { obtenerTemporadas } from '@/lib/temporadas/obtenerTemporadas'
import {
  obtenerCatalogoOrganizadores,
  obtenerOrganizadoresDeTemporada,
  type OrganizadorDeTemporada,
} from '@/lib/temporadas/organizadoresDeTemporada'
import type { OrganizadorCatalogo } from '@/lib/temporadas/organizadoresTemporada'
import EquiposDeTemporada, { type EquipoDeTemporada } from './EquiposDeTemporada'
import CabeceraTemporadas from '../CabeceraTemporadas'
import FranjaTemporada from './FranjaTemporada'
import ConfiguracionTemporada from './ConfiguracionTemporada'
import type { EquipoOpcion } from '@/lib/partidos/gestionPartidos'
import CompeticionesDeTemporada, {
  type CompeticionRow,
  type ProveedorOpcion,
  type CatalogoOpcion,
  type ClasificacionRow,
} from './CompeticionesDeTemporada'

export default async function PaginaDetalleTemporada({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermiso('gestionarDeportivo')
  const { id } = await params
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()

  const {
    temporadas,
    temporada,
    equipos,
    totalDeportistas,
    totalEntrenadores,
    equipoOpciones,
    competiciones,
    clasificaciones,
    proveedores,
    catalogo,
    catalogoOrganizadores,
    organizadores,
  } = await conTransaccion(async (client) => {
    const vacio = {
      temporadas: [] as TemporadaResumen[],
      temporada: null as TemporadaResumen | null,
      equipos: [] as EquipoDeTemporada[],
      totalDeportistas: 0,
      totalEntrenadores: 0,
      equipoOpciones: [] as EquipoOpcion[],
      competiciones: [] as CompeticionRow[],
      clasificaciones: [] as ClasificacionRow[],
      proveedores: [] as ProveedorOpcion[],
      catalogo: [] as CatalogoOpcion[],
      catalogoOrganizadores: [] as OrganizadorCatalogo[],
      organizadores: [] as OrganizadorDeTemporada[],
    }

    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return vacio

    // Feature #749: todas, para el selector de la cabecera; la consultada sale de ahí.
    const temporadas = await obtenerTemporadas(client)
    const temporada = temporadas.find((t) => t.id === id) ?? null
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
      temporadas,
      temporada,
      equipos,
      totalDeportistas: deportistasRows[0]?.total ?? 0,
      totalEntrenadores: entrenadoresRows[0]?.total ?? 0,
      equipoOpciones,
      competiciones,
      clasificaciones,
      proveedores,
      catalogo,
      // Feature #750: bloque «Organizadores» de la tarjeta de configuración.
      catalogoOrganizadores: await obtenerCatalogoOrganizadores(client),
      organizadores: await obtenerOrganizadoresDeTemporada(client, id),
    }
  }, usuarioId)

  if (!temporada) notFound()

  // Feature #749 (mockup `public/Mocks/seasons/Temporadas_Desktop.png`):
  // cabecera con selector, franja de la temporada y tres columnas
  // independientes (lección de `ResumenGridPrincipal`, bugfix #427) —
  // Configuración | Equipos | Competiciones. Equipos y Competiciones
  // conservan sus bloques hasta las #753 y #754. Por debajo de `xl` no caben
  // tres: Competiciones (con tabla) pasa a ocupar la fila de abajo entera.
  return (
    <div className="flex flex-col gap-6">
      <CabeceraTemporadas temporadas={temporadas} seleccionada={temporada} />

      <FranjaTemporada temporada={temporada} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <ConfiguracionTemporada
          key={temporada.id}
          temporada={temporada}
          catalogoOrganizadores={catalogoOrganizadores}
          organizadores={organizadores}
        />

        <div className="flex min-w-0 flex-col gap-6">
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
        </div>

        {/* `id`: destino de «Ver competiciones» de un organizador que no se puede deshabilitar (#750). */}
        <div id="competiciones" className="min-w-0 scroll-mt-4 lg:col-span-2 xl:col-span-1">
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
      </div>
    </div>
  )
}

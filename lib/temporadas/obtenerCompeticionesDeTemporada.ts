import type { PoolClient } from 'pg'
import { adaptadorEligeEquipoExterno, escudoOrganizadorDelAdaptador } from '@/lib/competiciones/proveedores/construirAdaptador'
import { competicionTerminada, type Modalidad, type SetsPorPartido } from '@/lib/competiciones/reglasCompeticion'
import type { CompeticionRow, ProveedorOpcion } from './competicionesDeTemporada'
import { zonaClubDe } from '@/lib/club'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'

/*
 * Solo servidor. Vive aparte de `competicionesDeTemporada.ts` porque ese módulo
 * lo importan componentes de cliente y `construirAdaptador` arrastra los
 * adaptadores (`LigaAdapter` → `pg`), que no pueden llegar al navegador.
 */
export async function obtenerCompeticionesDeTemporada(client: PoolClient, temporadaId: string): Promise<CompeticionRow[]> {
  const { rows } = await client.query<{
    id: string
    equipo_id: string
    equipo_nombre: string
    proveedor_id: string
    proveedor_nombre: string
    proveedor_code: string
    proveedor_adaptador: string
    external_id: string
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
    created_at: string
    modalidad: Modalidad
    sets_por_partido: SetsPorPartido
    fecha_fin: string | null
    equipo_externo: string | null
    temporada_externa: string | null
  }>(
    `select
       c.id, c.equipo_id, eq.nombre as equipo_nombre,
       c.proveedor_id, pc.nombre as proveedor_nombre, pc.code as proveedor_code,
       pc.adaptador as proveedor_adaptador, c.external_id,
       c.categoria, c.genero, c.division, c.grupo, c.nombre, c.tipo_competicion,
       c.estado_sync, c.ultima_sincronizacion_en, c.ultimo_error, c.created_at,
       c.modalidad, c.sets_por_partido, c.fecha_fin, c.equipo_externo, c.temporada_externa,
       exists(select 1 from partidos p where p.competicion_id = c.id and p.estado = 'finalizado') as tiene_partido_finalizado
     from competiciones c
     join equipos eq on eq.id = c.equipo_id
     join proveedores_competicion pc on pc.id = c.proveedor_id
    where eq.temporada_id = $1
    order by eq.nombre, c.created_at, c.id`,
    [temporadaId]
  )
  const hoy = fechaHoyEnZonaClub(await zonaClubDe(client)).fechaISO
  return rows.map((c) => ({
    id: c.id,
    equipoId: c.equipo_id,
    equipoNombre: c.equipo_nombre,
    proveedorId: c.proveedor_id,
    proveedorNombre: c.proveedor_nombre,
    proveedorCode: c.proveedor_code,
    proveedorEscudo: escudoOrganizadorDelAdaptador(c.proveedor_adaptador),
    externalId: c.external_id,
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
    creadaEn: new Date(c.created_at).toISOString(),
    modalidad: c.modalidad,
    setsPorPartido: c.sets_por_partido,
    fechaFin: c.fecha_fin,
    terminada: competicionTerminada(c.fecha_fin, hoy),
    equipoExterno: c.equipo_externo,
    temporadaExterna: c.temporada_externa,
  }))
}

/**
 * Organizadores que se ofrecen al crear una competición en la temporada:
 * solo los habilitados en ella (feature #750) y activos — "Manual" primero
 * (issue #359: es el seguro por defecto, no depende de ninguna API). Con los
 * si al enlazar se elige el equipo propio (feature #1063, Clupik).
 */
export async function obtenerProveedoresDeTemporada(client: PoolClient, temporadaId: string): Promise<ProveedorOpcion[]> {
  const { rows } = await client.query<Omit<ProveedorOpcion, 'eligeEquipoExterno'> & { adaptador: string }>(
    `select pc.id, pc.code, pc.nombre, pc.tipo, pc.adaptador
       from proveedores_competicion pc
       join temporada_organizadores o on o.proveedor_id = pc.id and o.temporada_id = $1
      where pc.activo = true
      order by (pc.code <> 'manual'), pc.nombre`,
    [temporadaId]
  )
  return rows.map(({ adaptador, ...p }) => ({ ...p, eligeEquipoExterno: adaptadorEligeEquipoExterno(adaptador) }))
}

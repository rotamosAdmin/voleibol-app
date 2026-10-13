import type { PoolClient } from 'pg'
import { etiquetaCompeticion } from '@/lib/competiciones/etiquetaCompeticion'
import { escudoOrganizadorDelAdaptador } from '@/lib/competiciones/proveedores/construirAdaptador'
import type { EquipoOpcion } from '@/lib/partidos/gestionPartidos'
import { competicionTerminada, type Modalidad, type SetsPorPartido } from '@/lib/competiciones/reglasCompeticion'

/**
 * Competiciones de una temporada (feature #754): lo que comparten el bloque
 * «Competiciones de la temporada» y el listado completo
 * (`/admin/temporadas/[id]/competiciones`). Antes vivía en
 * `CompeticionesDeTemporada` (issue #359), que esta feature retira.
 *
 * Cada fila de `competiciones` es el enlace de UN equipo con una
 * competición del organizador (`equipo_id` no nulo): varios equipos del
 * club en la misma competición son varias filas con el mismo organizador y
 * `external_id` — `agruparCompeticiones` las junta para «N equipos».
 */
export type CompeticionRow = {
  id: string
  equipoId: string
  equipoNombre: string
  proveedorId: string
  proveedorNombre: string
  proveedorCode: string
  /** Feature #762: logo que declara el adaptador del organizador; `null` (Manual, CSV) = icono genérico. */
  proveedorEscudo: string | null
  /** Id de la competición en el organizador; sintético (`manual-…`) en las manuales, que así nunca se agrupan. */
  externalId: string
  categoria: string | null
  genero: string | null
  division: string | null
  grupo: string | null
  nombre: string | null
  /** Tipo de competición del proveedor (issue #501), p. ej. "Federadas"/"Copa CAM" en FMVB — `null` para manual. */
  tipoCompeticion: string | null
  estadoSync: string
  ultimaSincronizacionEn: string | null
  ultimoError: string | null
  /** Issue #489: bloquea la edición (solo permite borrar, #490) si ya hay algún `partidos.estado = 'finalizado'` bajo esta competición. */
  tienePartidoFinalizado: boolean
  creadaEn: string
  /** Feature #764: modalidad, sets por partido (`null` = sin número fijo) y fecha de fin (`YYYY-MM-DD`, inclusiva). */
  modalidad: Modalidad
  setsPorPartido: SetsPorPartido
  fechaFin: string | null
  /** Pasada la fecha de fin (hora del club): ya no se sincroniza. */
  terminada: boolean
}

export type ProveedorOpcion = { id: string; nombre: string; code: string; tipo: string }

export type CatalogoOpcion = {
  proveedorId: string
  externalId: string
  temporadaExterna: string
  categoria: string | null
  genero: string | null
  division: string | null
  grupo: string | null
  /** Tipo de competición del proveedor (issue #501), p. ej. "Federadas"/"Copa CAM" en FMVB — `null` si el proveedor no lo distingue. */
  tipoCompeticion: string | null
}

export const ESTADOS_SYNC = ['sincronizado', 'pendiente', 'error'] as const
export type EstadoSync = (typeof ESTADOS_SYNC)[number]

export const ETIQUETA_ESTADO_SYNC: Record<string, string> = {
  pendiente: 'Pendiente',
  sincronizado: 'Sincronizado',
  error: 'Error',
}

export const TONO_ESTADO_SYNC: Record<string, 'neutral' | 'exito' | 'error'> = {
  pendiente: 'neutral',
  sincronizado: 'exito',
  error: 'error',
}

export const PROVEEDOR_MANUAL = 'manual'

/** Se ofrece sincronizarla: organizador con sincronización real (no manual) y sin fecha de fin pasada (feature #764). */
export function esSincronizable(competicion: Pick<CompeticionRow, 'proveedorCode' | 'terminada'>): boolean {
  return competicion.proveedorCode !== PROVEEDOR_MANUAL && !competicion.terminada
}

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
  }>(
    `select
       c.id, c.equipo_id, eq.nombre as equipo_nombre,
       c.proveedor_id, pc.nombre as proveedor_nombre, pc.code as proveedor_code,
       pc.adaptador as proveedor_adaptador, c.external_id,
       c.categoria, c.genero, c.division, c.grupo, c.nombre, c.tipo_competicion,
       c.estado_sync, c.ultima_sincronizacion_en, c.ultimo_error, c.created_at,
       c.modalidad, c.sets_por_partido, c.fecha_fin,
       exists(select 1 from partidos p where p.competicion_id = c.id and p.estado = 'finalizado') as tiene_partido_finalizado
     from competiciones c
     join equipos eq on eq.id = c.equipo_id
     join proveedores_competicion pc on pc.id = c.proveedor_id
    where eq.temporada_id = $1
    order by eq.nombre, c.created_at, c.id`,
    [temporadaId]
  )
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
    terminada: competicionTerminada(c.fecha_fin),
  }))
}

/** Equipos de la temporada para el formulario de competición y el filtro Equipo del listado. */
export async function obtenerEquiposOpcionDeTemporada(client: PoolClient, temporadaId: string): Promise<EquipoOpcion[]> {
  const { rows } = await client.query<{ id: string; nombre: string; entrenador_principal_id: string | null }>(
    'select id, nombre, entrenador_principal_id from equipos where temporada_id = $1 order by nombre',
    [temporadaId]
  )
  return rows.map((e) => ({ id: e.id, nombre: e.nombre, entrenadorPrincipalId: e.entrenador_principal_id }))
}

/**
 * Organizadores que se ofrecen al crear una competición en la temporada:
 * solo los habilitados en ella (feature #750) y activos — "Manual" primero
 * (issue #359: es el seguro por defecto, no depende de ninguna API).
 */
export async function obtenerProveedoresDeTemporada(client: PoolClient, temporadaId: string): Promise<ProveedorOpcion[]> {
  const { rows } = await client.query<ProveedorOpcion>(
    `select pc.id, pc.code, pc.nombre, pc.tipo
       from proveedores_competicion pc
       join temporada_organizadores o on o.proveedor_id = pc.id and o.temporada_id = $1
      where pc.activo = true
      order by (pc.code <> 'manual'), pc.nombre`,
    [temporadaId]
  )
  return rows
}

export async function obtenerCatalogoCompeticiones(client: PoolClient): Promise<CatalogoOpcion[]> {
  const { rows } = await client.query<{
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
  return rows.map((c) => ({
    proveedorId: c.proveedor_id,
    externalId: c.external_id,
    temporadaExterna: c.temporada_externa,
    categoria: c.categoria,
    genero: c.genero,
    division: c.division,
    grupo: c.grupo,
    tipoCompeticion: c.tipo_competicion,
  }))
}

/**
 * KPIs del bloque: una por estado real de `competiciones.estado_sync` (el
 * «Activas» del mockup no existe en el modelo). Cuentan filas — el enlace
 * de cada equipo —, que es donde vive el estado: dos equipos en la misma
 * competición pueden haberse sincronizado con resultado distinto.
 */
export function resumenCompeticiones(competiciones: Pick<CompeticionRow, 'estadoSync'>[]) {
  const de = (estado: EstadoSync) => competiciones.filter((c) => c.estadoSync === estado).length
  return { total: competiciones.length, sincronizadas: de('sincronizado'), pendientes: de('pendiente'), errores: de('error') }
}

export type GrupoCompeticion = {
  /** `proveedorId|externalId`. */
  clave: string
  etiqueta: string
  proveedorNombre: string
  proveedorEscudo: string | null
  /** Filas de la competición, una por equipo del club, por nombre de equipo. */
  competiciones: CompeticionRow[]
  conError: boolean
}

function claveDe(c: Pick<CompeticionRow, 'proveedorId' | 'externalId'>): string {
  return `${c.proveedorId}|${c.externalId}`
}

/**
 * Junta las filas que comparten organizador y `external_id` (la misma
 * competición, con varios equipos del club), de la configurada más
 * recientemente (su fila más nueva) a la más antigua.
 */
export function agruparCompeticiones(competiciones: CompeticionRow[]): GrupoCompeticion[] {
  const grupos = new Map<string, CompeticionRow[]>()
  for (const c of competiciones) {
    const clave = claveDe(c)
    grupos.set(clave, [...(grupos.get(clave) ?? []), c])
  }

  const masReciente = (filas: CompeticionRow[]) => filas.reduce((max, c) => (c.creadaEn > max ? c.creadaEn : max), '')

  return [...grupos.entries()]
    .map(([clave, filas]) => {
      const ordenadas = [...filas].sort((a, b) => a.equipoNombre.localeCompare(b.equipoNombre, 'es'))
      const grupo: GrupoCompeticion = {
        clave,
        etiqueta: etiquetaCompeticion(ordenadas[0]),
        proveedorNombre: ordenadas[0].proveedorNombre,
        proveedorEscudo: ordenadas[0].proveedorEscudo,
        competiciones: ordenadas,
        conError: ordenadas.some((c) => c.estadoSync === 'error'),
      }
      return { grupo, reciente: masReciente(ordenadas) }
    })
    .sort((a, b) => b.reciente.localeCompare(a.reciente) || a.grupo.etiqueta.localeCompare(b.grupo.etiqueta, 'es'))
    .map(({ grupo }) => grupo)
}

/** Filas de la misma competición que `competicion` (incluida ella), por nombre de equipo. */
export function grupoDe(competiciones: CompeticionRow[], competicion: CompeticionRow): CompeticionRow[] {
  const clave = claveDe(competicion)
  return competiciones.filter((c) => claveDe(c) === clave).sort((a, b) => a.equipoNombre.localeCompare(b.equipoNombre, 'es'))
}

export type FiltrosCompeticiones = {
  busqueda: string
  equipo: string
  organizador: string
  estado: string
}

/** Valor del parámetro `?estado=` de la URL, o `''` si no es un estado real. */
export function filtroEstadoDe(valor: string | undefined | null): string {
  return (ESTADOS_SYNC as readonly string[]).includes(valor ?? '') ? (valor as string) : ''
}

export function filtrarCompeticiones(competiciones: CompeticionRow[], filtros: FiltrosCompeticiones): CompeticionRow[] {
  const texto = filtros.busqueda.trim().toLocaleLowerCase('es')
  return competiciones.filter(
    (c) =>
      (!texto ||
        etiquetaCompeticion(c).toLocaleLowerCase('es').includes(texto) ||
        c.equipoNombre.toLocaleLowerCase('es').includes(texto)) &&
      (!filtros.equipo || c.equipoId === filtros.equipo) &&
      (!filtros.organizador || c.proveedorId === filtros.organizador) &&
      (!filtros.estado || c.estadoSync === filtros.estado)
  )
}

const URL_EN_TEXTO = /https?:\/\/\S+/gi
const MAX_LONGITUD_ERROR = 240

/**
 * `ultimo_error` tal como lo deja `CompetitionService` es el mensaje crudo
 * del adaptador. Para mostrarlo se quitan las URLs (pueden llevar ids o
 * parámetros internos del organizador) y se recorta: lo útil para el
 * administrador es el motivo, no el detalle técnico.
 */
export function mensajeErrorSincronizacion(error: string | null): string | null {
  if (!error) return null
  const limpio = error.replace(URL_EN_TEXTO, 'el organizador').replace(/\s+/g, ' ').trim()
  if (!limpio) return 'Error al sincronizar con el organizador.'
  return limpio.length > MAX_LONGITUD_ERROR ? `${limpio.slice(0, MAX_LONGITUD_ERROR - 1).trimEnd()}…` : limpio
}

/** Resumen de «Actualizar todo» (`sincronizarTemporadaAction`), igual en el bloque y en el listado. */
export function textoSincronizacionTemporada({ sincronizadas, errores }: { sincronizadas: number; errores: number }): {
  tono: 'exito' | 'error'
  texto: string
} {
  if (errores > 0) {
    return {
      tono: 'error',
      texto: `${sincronizadas} ${sincronizadas === 1 ? 'competición revisada' : 'competiciones revisadas'}, ${errores} con error.`,
    }
  }
  return { tono: 'exito', texto: sincronizadas === 1 ? '1 competición actualizada.' : `${sincronizadas} competiciones actualizadas.` }
}

import type { PoolClient } from 'pg'
import type { TipoPabellon } from './tipos'

/*
 * Lecturas del listado de Admin › Pabellones (`app/admin/pabellones/page.tsx`),
 * que calcula con ellas los balones disponibles de cada cancha.
 */

export type CanchaConBalones = {
  id: string
  nombre: string
  pabellon_id: string
  disponible: boolean
  cierre_fecha_fin: string | null
}

export type PabellonConCanchas = {
  id: string
  nombre: string
  direccion: string | null
  disponible: boolean
  cierre_fecha_fin: string | null
  sede_partidos: boolean
  proveedor_direccion_id: string | null
  proveedor_direccion_nombre: string | null
  pabellon_externo_id: string | null
  tipo: TipoPabellon
  descripcion: string | null
  imagen_url: string | null
  canchas: CanchaConBalones[]
}

export type FilaBalonAsignado = { cancha_id: string; tipo_balon: string; cantidad: number }
export type FilaChecklist = { id: string; pabellon_id: string; texto: string; requiere_foto: boolean; orden: number }
export type FilaSesionBalon = { cancha_id: string; tipo_balon: string; balones_perdidos: number | null }
export type FilaPartidoBalon = { cancha_id: string; tipo_balon: string; balones_no_devueltos: number | null }

/** Feature #267: incidencias de balones abiertas, y las ya repuestas de fin/partido (devuelven balones al resolverse). */
export type FilaIncidenciaBalones = {
  id: string
  pabellon_id: string | null
  cancha_id: string
  tipo_balon: string
  balones_faltantes: number
  origen_balones: 'inicio' | 'fin' | 'partido'
  estado: 'abierta' | 'resuelta'
  descripcion: string | null
  fecha_hora: string
}

/** Proveedor de competiciones activo tipo "federacion" (FMVB/RFEVB) — issue #509, selector "Importar de federación". */
export type ProveedorFederacionOpcion = { id: string; code: string; nombre: string }

/** Pabellones por nombre, cada uno con sus canchas (sin ordenar). */
export async function obtenerPabellonesConSusCanchas(client: PoolClient): Promise<PabellonConCanchas[]> {
  const { rows: pabellonesRows } = await client.query<Omit<PabellonConCanchas, 'canchas'>>(
    `select p.id, p.nombre, p.direccion, p.disponible, p.cierre_fecha_fin, p.sede_partidos,
            p.proveedor_direccion_id, pc.nombre as proveedor_direccion_nombre, p.pabellon_externo_id,
            p.tipo, p.descripcion, p.imagen_url
       from pabellones p
       left join proveedores_competicion pc on pc.id = p.proveedor_direccion_id
      order by p.nombre`
  )
  const { rows: canchasRows } = await client.query<CanchaConBalones>(
    'select id, nombre, pabellon_id, disponible, cierre_fecha_fin from canchas'
  )
  return pabellonesRows.map((p) => ({
    ...p,
    canchas: canchasRows.filter((c) => c.pabellon_id === p.id),
  }))
}

/** Inventario configurado de cada cancha, por tipo de balón. */
export async function obtenerBalonesAsignados(client: PoolClient): Promise<FilaBalonAsignado[]> {
  const { rows } = await client.query<FilaBalonAsignado>('select cancha_id, tipo_balon, cantidad from canchas_balones')
  return rows
}

/** Balones perdidos en todos los entrenamientos, por cancha y tipo. */
export async function obtenerBalonesPerdidosEntrenamientos(client: PoolClient): Promise<FilaSesionBalon[]> {
  const { rows } = await client.query<FilaSesionBalon>(
    `select e.cancha_id, s.tipo_balon, s.balones_perdidos
     from sesiones s
     join eventos e on e.id = s.evento_id`
  )
  return rows
}

/** Balones no devueltos en todos los partidos con cancha, por cancha y tipo. */
export async function obtenerBalonesNoDevueltosPorCancha(client: PoolClient): Promise<FilaPartidoBalon[]> {
  const { rows } = await client.query<FilaPartidoBalon>(
    `select e.cancha_id, p.tipo_balon, p.balones_no_devueltos
     from partidos p
     join eventos e on e.id = p.evento_id
     where e.cancha_id is not null`
  )
  return rows
}

export async function obtenerIncidenciasBalonesPabellones(client: PoolClient): Promise<FilaIncidenciaBalones[]> {
  const { rows } = await client.query<FilaIncidenciaBalones>(
    'select id, pabellon_id, cancha_id, tipo_balon, balones_faltantes, origen_balones, estado, descripcion, fecha_hora from incidencias_balones_pabellones()'
  )
  return rows
}

/**
 * Solo proveedores tipo "federacion" (FMVB/RFEVB) tienen catálogo de
 * pabellones del club (issue #509) — "manual"/"csv" no encajan aquí, a
 * diferencia del selector de Competiciones que sí los ofrece.
 */
export async function obtenerProveedoresFederacion(client: PoolClient): Promise<ProveedorFederacionOpcion[]> {
  const { rows } = await client.query<ProveedorFederacionOpcion>(
    `select id, code, nombre from proveedores_competicion
      where activo = true and tipo = 'federacion'
      order by nombre`
  )
  return rows
}

/** Feature #450: elementos de la checklist de cierre de todos los pabellones. */
export async function obtenerItemsChecklistPabellones(client: PoolClient): Promise<FilaChecklist[]> {
  const { rows } = await client.query<FilaChecklist>(
    'select id, pabellon_id, texto, requiere_foto, orden from pabellon_checklist_items order by orden, created_at'
  )
  return rows
}

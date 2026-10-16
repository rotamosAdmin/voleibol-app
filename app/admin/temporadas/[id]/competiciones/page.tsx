import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import {
  filtroEstadoDe,
  obtenerCatalogoCompeticiones,
  obtenerEquiposOpcionDeTemporada,
  obtenerProveedoresDeTemporada,
} from '@/lib/temporadas/competicionesDeTemporada'
import { obtenerCompeticionesDeTemporada } from '@/lib/temporadas/obtenerCompeticionesDeTemporada'
import CompeticionesExplorer from './CompeticionesExplorer'

/**
 * Listado completo de competiciones de una temporada (feature #754). Los
 * filtros de la URL solo fijan el estado inicial de `CompeticionesExplorer`:
 * `?estado=error` lo abre el KPI «Con errores» del bloque de la temporada;
 * `?equipo=` la competición de un equipo en el listado de equipos;
 * `?organizador=` el «Ver competiciones» de un organizador que no se puede
 * deshabilitar; `?nuevo=1` abre el alta desde el estado vacío del bloque.
 */
export default async function PaginaCompeticiones({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ equipo?: string; organizador?: string; estado?: string; nuevo?: string }>
}) {
  await exigirPermiso('gestionarDeportivo')
  const { id: temporadaId } = await params
  const sp = await searchParams

  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null

    const { rows } = await client.query<{ id: string; nombre: string; cerrada: boolean }>(
      'select id, nombre, cerrada from temporadas where id = $1',
      [temporadaId]
    )
    const temporada = rows[0]
    if (!temporada) return null

    return {
      temporada,
      competiciones: await obtenerCompeticionesDeTemporada(client, temporadaId),
      equipos: await obtenerEquiposOpcionDeTemporada(client, temporadaId),
      proveedores: await obtenerProveedoresDeTemporada(client, temporadaId),
      catalogo: await obtenerCatalogoCompeticiones(client),
    }
  }, usuarioId)

  if (!datos) notFound()

  // Filtro Organizador: los habilitados y, por si acaso, los de alguna
  // competición ya enlazada (un organizador con competiciones no se puede
  // deshabilitar, #750, pero sí desactivar el proveedor).
  const organizadores = new Map(datos.proveedores.map((p) => [p.id, p.nombre]))
  for (const c of datos.competiciones) organizadores.set(c.proveedorId, c.proveedorNombre)

  return (
    <CompeticionesExplorer
      temporada={datos.temporada}
      competiciones={datos.competiciones}
      equipos={datos.equipos}
      organizadores={[...organizadores].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))}
      proveedores={datos.proveedores}
      catalogo={datos.catalogo}
      filtrosIniciales={{
        equipo: sp.equipo ?? '',
        organizador: sp.organizador ?? '',
        estado: filtroEstadoDe(sp.estado),
      }}
      abrirAlta={sp.nuevo === '1'}
    />
  )
}

import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { filtroCompeticionDe, obtenerEquiposDeTemporada, type EquipoTemporada } from '@/lib/temporadas/equiposDeTemporada'
import EquiposExplorer from './EquiposExplorer'

/**
 * Listado completo de equipos de una temporada (feature #753). Los
 * filtros de la URL solo fijan el estado inicial de `EquiposExplorer`
 * (`?competicion=sin` lo abre el KPI «Sin competición» del bloque de la
 * temporada); se conservan `tipo_liga`/`categoria`/`genero` de antes.
 */
export default async function PaginaEquipos({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tipo_liga?: string; categoria?: string; genero?: string; competicion?: string; nuevo?: string }>
}) {
  await exigirPermiso('gestionarDeportivo')
  const { id: temporadaId } = await params
  const sp = await searchParams

  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()

  const { temporada, equipos } = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return { temporada: null, equipos: [] as EquipoTemporada[] }

    const { rows } = await client.query<{ id: string; nombre: string; cerrada: boolean }>(
      'select id, nombre, cerrada from temporadas where id = $1',
      [temporadaId]
    )
    const temporada = rows[0] ?? null
    if (!temporada) return { temporada: null, equipos: [] as EquipoTemporada[] }

    return { temporada, equipos: await obtenerEquiposDeTemporada(client, temporadaId) }
  }, usuarioId)

  if (!temporada) notFound()

  return (
    <EquiposExplorer
      temporada={temporada}
      equipos={equipos}
      filtrosIniciales={{
        tipoLiga: sp.tipo_liga ?? '',
        categoria: sp.categoria ?? '',
        genero: sp.genero ?? '',
        competicion: filtroCompeticionDe(sp.competicion),
      }}
      abrirAlta={sp.nuevo === '1'}
    />
  )
}

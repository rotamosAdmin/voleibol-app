import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerLigas, obtenerTemporadasParaLigas, type Liga, type TemporadaOpcion } from '@/lib/ligas/ligasDeClub'
import LigasExplorer from './LigasExplorer'

/**
 * Torneos y Ligas (feature #828): las ligas que organiza el propio club, cada
 * una un organizador de competición más, y sus ediciones por temporada.
 */
export default async function PaginaLigas() {
  await exigirPermiso('gestionarDeportivo')
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()

  const { ligas, temporadas } = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) {
      return { ligas: [] as Liga[], temporadas: [] as TemporadaOpcion[] }
    }
    return { ligas: await obtenerLigas(client), temporadas: await obtenerTemporadasParaLigas(client) }
  }, usuarioId)

  return <LigasExplorer ligas={ligas} temporadas={temporadas} />
}

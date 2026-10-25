import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerClubesLiga } from '@/lib/ligas/clubesLiga'
import {
  obtenerCabeceraEdicion,
  obtenerEquiposDisponibles,
  obtenerPabellonesDelClub,
  obtenerPabellonesLiga,
  obtenerParticipantes,
} from '@/lib/ligas/edicionLiga'
import { obtenerArbitros, obtenerAsignacionesEdicion } from '@/lib/ligas/arbitrosLigaDb'
import { obtenerClasificacionEdicion } from '@/lib/ligas/clasificacionDb'
import { obtenerCrucesPrevios, obtenerDuracionPartidoEdicion, obtenerJornadas } from '@/lib/ligas/jornadasLigaDb'
import { obtenerPartidosLiga } from '@/lib/ligas/partidosLigaVista'
import EdicionLigaExplorer from '../../EdicionLigaExplorer'
import { esUuid } from '@/lib/validacion'


/**
 * Edición de una liga en una temporada (feature #829): sus clubs participantes y
 * pabellones, en pestañas (`?pestana=pabellones`; por defecto, participantes).
 */
export default async function PaginaEdicionLiga({
  params,
  searchParams,
}: {
  params: Promise<{ ligaId: string; temporadaId: string }>
  searchParams: Promise<{ pestana?: string }>
}) {
  await exigirPermiso('gestionarDeportivo')
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()
  const { ligaId, temporadaId } = await params
  const { pestana: pestanaPedida } = await searchParams
  if (!esUuid(ligaId) || !esUuid(temporadaId)) notFound()
  const pestana = pestanaPedida === 'pabellones' || pestanaPedida === 'jornadas' || pestanaPedida === 'clasificacion' ? pestanaPedida : 'participantes'

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null
    const edicion = await obtenerCabeceraEdicion(client, ligaId, temporadaId)
    if (!edicion) return null
    return {
      edicion,
      clubes: await obtenerClubesLiga(client, edicion.id),
      participantes: await obtenerParticipantes(client, edicion.id),
      equiposDisponibles: await obtenerEquiposDisponibles(client, edicion.id),
      pabellones: await obtenerPabellonesLiga(client, edicion.id),
      pabellonesClub: await obtenerPabellonesDelClub(client),
      jornadas: await obtenerJornadas(client, edicion.id),
      partidosLiga: await obtenerPartidosLiga(client, edicion.id),
      yaCruzados: await obtenerCrucesPrevios(client, edicion.id),
      duracionPartidoMin: await obtenerDuracionPartidoEdicion(client, edicion.id),
      clasificacion: await obtenerClasificacionEdicion(client, edicion.id),
      arbitros: await obtenerArbitros(client),
      asignaciones: await obtenerAsignacionesEdicion(client, edicion.id),
      puedeCorregir: await comprobarPermiso(client, 'corregirPartidoFinalizadoLiga'),
    }
  }, usuarioId)
  if (!datos) notFound()

  return <EdicionLigaExplorer {...datos} pestana={pestana} />
}

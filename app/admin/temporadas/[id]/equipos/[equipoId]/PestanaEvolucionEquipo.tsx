import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerEquipoDeTemporada } from '@/lib/temporadas/detalleEquipo'
import { obtenerInformacionEquipo } from '@/lib/equipos/obtenerInformacionEquipo'
import SeccionInformacionEquipo from '@/components/equipos/SeccionInformacionEquipo'
import CabeceraFichaEquipo from './CabeceraFichaEquipo'

/**
 * Pestaña «Evolución» de la ficha de un equipo de Admin (feature #1066): la
 * misma sección que ven en solo lectura Entrenador, Deportista y Familia.
 * Una sola transacción: el equipo (para la cabecera) y su información.
 */
export default async function PestanaEvolucionEquipo({
  temporadaId,
  equipoId,
  usuarioId,
}: {
  temporadaId: string
  equipoId: string
  usuarioId: string
}) {
  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null
    const equipo = await obtenerEquipoDeTemporada(client, equipoId, temporadaId)
    if (!equipo) return null
    return { equipo, informacion: await obtenerInformacionEquipo(client, equipoId) }
  }, usuarioId)

  if (!datos?.informacion) notFound()

  return (
    <div>
      <CabeceraFichaEquipo temporadaId={temporadaId} equipo={datos.equipo} pestana="evolucion" />
      <SeccionInformacionEquipo informacion={datos.informacion} />
    </div>
  )
}

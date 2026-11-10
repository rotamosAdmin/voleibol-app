import { notFound, redirect } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { esUuid } from '@/lib/validacion'
import { obtenerTemporadaDeEquipo } from '@/lib/equipos/obtenerInformacionEquipo'

/**
 * Feature #1066: enlace corto a la información de un equipo desde un partido
 * (que no conoce la temporada del equipo). Lleva a la pestaña Evolución de su
 * ficha de Temporadas.
 */
export default async function PaginaEquipoAdmin({ params }: { params: Promise<{ equipoId: string }> }) {
  await exigirPermiso('gestionarDeportivo')
  const { equipoId } = await params
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId || !esUuid(equipoId)) notFound()

  const temporadaId = await conTransaccion((client) => obtenerTemporadaDeEquipo(client, equipoId), usuarioId)
  if (!temporadaId) notFound()
  redirect(`/admin/temporadas/${temporadaId}/equipos/${equipoId}?pestana=evolucion`)
}

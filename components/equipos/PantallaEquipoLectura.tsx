import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { esUuid } from '@/lib/validacion'
import { obtenerInformacionEquipo } from '@/lib/equipos/obtenerInformacionEquipo'
import SeccionInformacionEquipo from './SeccionInformacionEquipo'

/**
 * Feature #1066: página de solo lectura con la información de un equipo para
 * Entrenador, Deportista y Familia (`/<área>/equipo/[equipoId]`); la
 * pestaña Evolución de Admin usa la misma `SeccionInformacionEquipo`. Cada
 * `page.tsx` comprueba el permiso de su área y solo aporta a dónde vuelve.
 * Solo datos de competición, los mismos que ya publica la web pública.
 */
export default async function PantallaEquipoLectura({
  equipoId,
  volverHref,
  volverTexto,
}: {
  equipoId: string
  volverHref: string
  volverTexto: string
}) {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')
  if (!esUuid(equipoId)) notFound()

  const informacion = await conTransaccion((client) => obtenerInformacionEquipo(client, equipoId), usuarioId)
  if (!informacion) notFound()

  return (
    <div>
      <Link href={volverHref} className="text-xs text-text-secondary hover:underline">← {volverTexto}</Link>
      <h2 className="mb-4 mt-2 font-display font-semibold uppercase tracking-wide text-ink">{informacion.nombre}</h2>
      <SeccionInformacionEquipo informacion={informacion} />
    </div>
  )
}

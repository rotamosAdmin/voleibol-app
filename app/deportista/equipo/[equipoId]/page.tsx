import { exigirPermiso } from '@/lib/auth/permisos'
import PantallaEquipoLectura from '@/components/equipos/PantallaEquipoLectura'

/** Feature #1066: información del equipo en solo lectura (se llega desde el nombre del equipo en un partido). */
export default async function PaginaEquipoDeportista({ params }: { params: Promise<{ equipoId: string }> }) {
  await exigirPermiso('accederDeportista')
  const { equipoId } = await params
  return <PantallaEquipoLectura equipoId={equipoId} volverHref="/deportista" volverTexto="Volver a mi actividad" />
}

import { exigirPermiso } from '@/lib/auth/permisos'
import PantallaEquipoLectura from '@/components/equipos/PantallaEquipoLectura'

/** Feature #1066: información del equipo en solo lectura (se llega desde el nombre del equipo en un partido). */
export default async function PaginaEquipoEntrenador({ params }: { params: Promise<{ equipoId: string }> }) {
  await exigirPermiso('accederEntrenador')
  const { equipoId } = await params
  return <PantallaEquipoLectura equipoId={equipoId} volverHref="/entrenador/partido" volverTexto="Volver a partidos" />
}

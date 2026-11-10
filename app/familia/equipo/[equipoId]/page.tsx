import { exigirPermiso } from '@/lib/auth/permisos'
import PantallaEquipoLectura from '@/components/equipos/PantallaEquipoLectura'

/** Feature #1066: información del equipo en solo lectura (se llega desde el nombre del equipo en un partido). */
export default async function PaginaEquipoFamilia({ params }: { params: Promise<{ equipoId: string }> }) {
  await exigirPermiso('accederFamilia')
  const { equipoId } = await params
  return <PantallaEquipoLectura equipoId={equipoId} volverHref="/familia" volverTexto="Volver a familia" />
}

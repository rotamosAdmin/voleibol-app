import FormularioSolicitud from './FormularioSolicitud'
import { exigirPermiso } from '@/lib/auth/permisos'

export default async function PaginaNuevaSolicitud() {
  await exigirPermiso('accederEntrenador')
  return <FormularioSolicitud volverHref="/entrenador" volverEtiqueta="Volver al inicio" />
}

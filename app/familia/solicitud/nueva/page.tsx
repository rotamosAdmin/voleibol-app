import FormularioSolicitud from '@/app/entrenador/solicitud/nueva/FormularioSolicitud'
import { exigirPermiso } from '@/lib/auth/permisos'

export default async function PaginaNuevaSolicitudFamilia() {
  await exigirPermiso('accederFamilia')
  return <FormularioSolicitud volverHref="/familia" volverEtiqueta="Volver a Familia" />
}

import FormularioMensajeEquipo from './FormularioMensajeEquipo'
import { exigirPermiso } from '@/lib/auth/permisos'

export default async function PaginaMensajeEquipo() {
  await exigirPermiso('accederEntrenador')
  return <FormularioMensajeEquipo />
}

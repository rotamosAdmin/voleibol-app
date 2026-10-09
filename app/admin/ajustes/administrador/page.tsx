import { exigirPermiso } from '@/lib/auth/permisos'
import PestanaPendiente from '../PestanaPendiente'

export default async function PaginaAjustesAdministrador() {
  await exigirPermiso('gestionarClub')
  return <PestanaPendiente id="administrador" />
}

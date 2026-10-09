import { exigirPermiso } from '@/lib/auth/permisos'
import PestanaPendiente from '../PestanaPendiente'

export default async function PaginaAjustesGeneral() {
  await exigirPermiso('gestionarClub')
  return <PestanaPendiente id="general" />
}

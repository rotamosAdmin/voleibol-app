import { exigirPermiso } from '@/lib/auth/permisos'
import PestanaPendiente from '../PestanaPendiente'

export default async function PaginaAjustesIdentidad() {
  await exigirPermiso('gestionarClub')
  return <PestanaPendiente id="identidad" />
}

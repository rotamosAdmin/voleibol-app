import { exigirPermiso } from '@/lib/auth/permisos'
import PestanaPendiente from '../PestanaPendiente'

export default async function PaginaAjustesApariencia() {
  await exigirPermiso('gestionarClub')
  return <PestanaPendiente id="apariencia" />
}

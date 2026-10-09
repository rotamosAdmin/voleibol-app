import { exigirPermiso } from '@/lib/auth/permisos'
import PestanaPendiente from '../PestanaPendiente'

export default async function PaginaAjustesInformacion() {
  await exigirPermiso('gestionarClub')
  return <PestanaPendiente id="informacion" />
}

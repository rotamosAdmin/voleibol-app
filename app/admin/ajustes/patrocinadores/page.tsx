import { exigirPermiso } from '@/lib/auth/permisos'
import { obtenerPatrocinadores } from '@/lib/obtenerPatrocinadores'
import PestanaPatrocinadores from './PestanaPatrocinadores'

export default async function PaginaAjustesPatrocinadores() {
  await exigirPermiso('gestionarClub')
  const patrocinadores = await obtenerPatrocinadores({ soloActivos: false })
  return <PestanaPatrocinadores patrocinadores={patrocinadores} />
}

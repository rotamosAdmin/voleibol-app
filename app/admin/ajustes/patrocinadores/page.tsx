import { exigirPermiso } from '@/lib/auth/permisos'
import { obtenerAjustesPatrocinadores } from '@/lib/obtenerPatrocinadores'
import PestanaPatrocinadores from './PestanaPatrocinadores'

export default async function PaginaAjustesPatrocinadores() {
  await exigirPermiso('gestionarClub')
  const { patrocinadores, ordenAleatorio } = await obtenerAjustesPatrocinadores()
  return <PestanaPatrocinadores patrocinadores={patrocinadores} ordenAleatorio={ordenAleatorio} />
}

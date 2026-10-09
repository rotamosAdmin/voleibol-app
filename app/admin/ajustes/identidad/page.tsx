import { exigirPermiso } from '@/lib/auth/permisos'
import { obtenerIdentidadClub } from '@/lib/club'
import { obtenerVersionAplicacion } from '@/lib/versionAplicacion'
import PestanaIdentidad from './PestanaIdentidad'

export default async function PaginaAjustesIdentidad() {
  await exigirPermiso('gestionarClub')
  const [identidad, version] = await Promise.all([obtenerIdentidadClub(), obtenerVersionAplicacion()])
  return <PestanaIdentidad identidad={identidad} version={version} />
}

import { exigirPermiso } from '@/lib/auth/permisos'
import { obtenerIdentidadClub } from '@/lib/club'
import { INFORMACION_VERSION } from '@/lib/versionAplicacion'
import PestanaIdentidad from './PestanaIdentidad'

export default async function PaginaAjustesIdentidad() {
  await exigirPermiso('gestionarClub')
  const identidad = await obtenerIdentidadClub()
  return <PestanaIdentidad identidad={identidad} version={INFORMACION_VERSION} />
}

import { exigirPermiso } from '@/lib/auth/permisos'
import { obtenerDatosAjustesAdministrador } from './datos'
import PestanaAdministrador from './PestanaAdministrador'

export default async function PaginaAjustesAdministrador() {
  const identidad = await exigirPermiso('gestionarClub')
  const datos = await obtenerDatosAjustesAdministrador(identidad.usuarioId)
  return <PestanaAdministrador propia={datos.propia} equipo={datos.equipo} emailProteccionDatos={datos.emailProteccionDatos} uso={datos.uso} />
}

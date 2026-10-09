import { exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { obtenerClubActual, obtenerPaletaClub } from '@/lib/club'
import PestanaApariencia from './PestanaApariencia'

export default async function PaginaAjustesApariencia() {
  await exigirPermiso('gestionarClub')
  const usuarioId = await obtenerUsuarioActual()
  const [{ paleta }, club, identidad] = await Promise.all([
    obtenerPaletaClub(),
    obtenerClubActual(),
    usuarioId ? obtenerIdentidad(usuarioId) : null,
  ])
  return <PestanaApariencia paleta={paleta} club={club} nombreUsuario={identidad?.nombre ?? null} />
}

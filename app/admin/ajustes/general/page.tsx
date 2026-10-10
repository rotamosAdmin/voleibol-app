import { exigirPermiso } from '@/lib/auth/permisos'
import { obtenerDuracionEntrenamientoClub } from '@/lib/club'
import { etiquetaZonaClub } from '@/lib/zonaHoraria'
import PestanaGeneral from './PestanaGeneral'

export default async function PaginaAjustesGeneral() {
  await exigirPermiso('gestionarClub')
  const duracionEntrenamientoMinutos = await obtenerDuracionEntrenamientoClub()
  // En el servidor: el desfase depende de la fecha y así no difiere al hidratar.
  return <PestanaGeneral duracionEntrenamientoMinutos={duracionEntrenamientoMinutos} zonaHoraria={etiquetaZonaClub()} />
}

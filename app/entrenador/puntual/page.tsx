import PantallaEntrenamientoPuntual from './PantallaEntrenamientoPuntual'
import { exigirPermiso } from '@/lib/auth/permisos'

export default async function PaginaEntrenamientoPuntual() {
  await exigirPermiso('accederEntrenador')
  return <PantallaEntrenamientoPuntual />
}

import PantallaEntrenamientoPuntual from './PantallaEntrenamientoPuntual'
import { cargarDatosEntrenamientoPuntual } from './actions'
import { exigirPermiso } from '@/lib/auth/permisos'

export default async function PaginaEntrenamientoPuntual() {
  await exigirPermiso('accederEntrenador')
  const datos = await cargarDatosEntrenamientoPuntual()
  return <PantallaEntrenamientoPuntual {...datos} />
}

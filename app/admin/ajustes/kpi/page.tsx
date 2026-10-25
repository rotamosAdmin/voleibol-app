import { exigirPermiso } from '@/lib/auth/permisos'
import { obtenerResumenVisitas } from '@/lib/webPublica/visitas'
import PestanaKpi from './PestanaKpi'

export default async function PaginaAjustesKpi() {
  await exigirPermiso('gestionarClub')
  const resumen = await obtenerResumenVisitas()
  return <PestanaKpi resumen={resumen} />
}

import { redirect } from 'next/navigation'
import { exigirPermiso, puede } from '@/lib/auth/permisos'
import ImportarDeportistas from './ImportarDeportistas'

// Feature #637: importar exige dar de alta deportistas (`gestionarPersonas`)
// y meterlos en un equipo (`gestionarDeportivo`) — igual que la ruta
// POST /api/importar-deportistas, que vuelve a comprobarlo.
export default async function PaginaImportarDeportistas() {
  const identidad = await exigirPermiso('gestionarPersonas')
  if (!puede(identidad, 'gestionarDeportivo')) redirect('/admin/personas')

  return <ImportarDeportistas />
}

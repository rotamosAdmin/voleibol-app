import PaginaMiCuenta from '@/components/cuenta/PaginaMiCuenta'
import { exigirPermiso } from '@/lib/auth/permisos'

// "Mi cuenta" (feature #723) en el layout de esta área.
export default async function PaginaCuenta() {
  await exigirPermiso('accederDeportista')
  return <PaginaMiCuenta />
}

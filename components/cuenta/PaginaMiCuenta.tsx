import { redirect } from 'next/navigation'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { puede } from '@/lib/auth/permisos'
import { obtenerCuentaPropia } from '@/lib/cuentaPropia'
import MiCuenta from './MiCuenta'

/**
 * Página "Mi cuenta" (feature #723), la misma en /admin, /entrenador,
 * /deportista y /familia: cada `cuenta/page.tsx` la reexporta dentro del
 * layout de su área, que ya decide quién puede estar ahí. La cuenta es
 * siempre la de la sesión. Lo que la cuenta NO puede hacer solo lo ve el
 * administrador (`gestionarClub`); al resto le basta con lo que sí puede.
 */
export default async function PaginaMiCuenta() {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')
  const [cuenta, identidad] = await Promise.all([obtenerCuentaPropia(usuarioId), obtenerIdentidad(usuarioId)])
  return <MiCuenta cuenta={cuenta} verNoPuede={puede(identidad, 'gestionarClub')} />
}

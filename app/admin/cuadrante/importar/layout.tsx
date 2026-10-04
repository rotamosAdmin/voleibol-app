import { exigirPermiso } from '@/lib/auth/permisos'

// La página es un Client Component: la guardia de permiso (feature #581)
// va aquí, igual que en el resto de páginas de /admin.
export default async function LayoutImportarHorarios({ children }: { children: React.ReactNode }) {
  await exigirPermiso('gestionarDeportivo')
  return children
}

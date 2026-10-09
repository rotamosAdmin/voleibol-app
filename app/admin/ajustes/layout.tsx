import { Settings } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import { exigirPermiso } from '@/lib/auth/permisos'
import PestanasAjustes from './PestanasAjustes'

/**
 * Ajustes (feature #670, épica #669 · mockup
 * `public/Mocks/adjustments/Identidad_Desktop.png`): cabecera y pestañas
 * compartidas por las cinco pestañas, cada una en su propia ruta. Solo el
 * admin (`gestionarClub`); cada página lo vuelve a exigir, porque un layout
 * no se vuelve a ejecutar al navegar entre sus hijas.
 */
export default async function LayoutAjustes({ children }: { children: React.ReactNode }) {
  await exigirPermiso('gestionarClub')
  return (
    <div className="space-y-6">
      <PageHeader
        titulo="Ajustes"
        subtitulo="Personaliza la configuración de tu club"
        icono={<Settings size={40} strokeWidth={1.75} className="text-club" />}
        sinSeparador
      />
      <PestanasAjustes />
      {children}
    </div>
  )
}

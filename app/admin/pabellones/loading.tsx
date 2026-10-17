import { MapPin } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'

export default function CargandoPabellones() {
  return (
    <div>
      <PageHeader titulo="Pabellones y canchas" icono={<MapPin size={28} className="text-club" aria-hidden="true" />} />
      <p className="mt-6 text-sm font-body text-text-secondary" role="status">
        Cargando pabellones…
      </p>
    </div>
  )
}

import { Info } from 'lucide-react'
import type { VersionAplicacion } from '@/lib/versionAplicacion'
import { fechaCorta } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

/**
 * "Versión de la aplicación" de Ajustes › Identidad (feature #672): el
 * número de versión a la izquierda y la fecha del despliegue (sin hora) a la derecha, en la misma línea. Sin
 * entorno ni migración. De los datos del mockup tampoco se pintan "Última
 * versión" ni "Todo correcto" (no hay fuente que permita afirmarlos);
 * "Información del sistema" no se implementa (#676, no planificada).
 * "Exportar configuración" (#677) va en el pie de la pestaña
 * (BloqueConfiguracionPortable).
 */
export default function BloqueVersionAplicacion({ version }: { version: VersionAplicacion }) {
  const zona = useZonaClub()
  return (
    <div className="rounded-lg border border-line bg-club/5 p-4">
      <h3 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wide text-ink">
        <Info size={18} strokeWidth={1.75} className="text-club" aria-hidden="true" />
        Versión de la aplicación
      </h3>
      <div className="mt-3 flex items-baseline justify-between gap-4">
        <p className="font-display text-lg font-bold text-club">v{version.version}</p>
        {version.fechaCompilacion && (
          <p className="font-body text-sm text-text-secondary">{fechaCorta(version.fechaCompilacion, zona)}</p>
        )}
      </div>
    </div>
  )
}

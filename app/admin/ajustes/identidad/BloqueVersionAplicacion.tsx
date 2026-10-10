import { Info } from 'lucide-react'
import type { VersionAplicacion } from '@/lib/versionAplicacion'

function formatearFechaHora(iso: string): string {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(new Date(iso))
    .replace(',', '')
}

/**
 * "Versión de la aplicación" de Ajustes › Identidad (feature #672). Del
 * mockup se omiten "Última versión" y "Todo correcto": no hay ninguna
 * fuente que permita afirmarlos. "Información del sistema" no se
 * implementa (#676, no planificada); "Exportar configuración" (#677) va en
 * el pie de la pestaña (BloqueExportarConfiguracion).
 */
export default function BloqueVersionAplicacion({ version }: { version: VersionAplicacion }) {
  const filas: [string, string][] = [
    ['Fecha de compilación', version.fechaCompilacion ? formatearFechaHora(version.fechaCompilacion) : '—'],
    ['Entorno', version.entorno],
    ['Base de datos', version.baseDatos ?? '—'],
  ]
  return (
    <div className="rounded-lg border border-line bg-club/5 p-4">
      <h3 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wide text-ink">
        <Info size={18} strokeWidth={1.75} className="text-club" aria-hidden="true" />
        Versión de la aplicación
      </h3>
      <p className="mt-4 font-display text-3xl font-bold text-club">v{version.version}</p>
      <dl className="mt-4 flex flex-col gap-3 text-sm font-body">
        {filas.map(([etiqueta, valor]) => (
          <div key={etiqueta} className="flex items-start justify-between gap-4">
            <dt className="text-text-secondary">{etiqueta}</dt>
            <dd className="min-w-0 break-words text-right text-ink">{valor}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

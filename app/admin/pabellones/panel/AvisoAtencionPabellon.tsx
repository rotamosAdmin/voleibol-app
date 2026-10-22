import { ChevronRight, TriangleAlert } from 'lucide-react'
import type { resumenFaltantesPabellon } from '@/lib/pabellones/faltantes'
import type { PabellonPantalla } from '../modelo'

type Props = {
  resumen: NonNullable<ReturnType<typeof resumenFaltantesPabellon>>
  incidenciasBalones: NonNullable<PabellonPantalla['incidenciasBalones']>
  nombreCancha: (id: string) => string
  enlaceOperaciones: boolean
  verDetalles: boolean
  onAlternarDetalles: () => void
}

/** Alerta «Este pabellón requiere atención»: canchas con menos balones de los asignados (feature #267). */
export default function AvisoAtencionPabellon({ resumen, incidenciasBalones, nombreCancha, enlaceOperaciones, verDetalles, onAlternarDetalles }: Props) {
  return (
    <div role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-3">
      <div className="flex items-start gap-3">
        <TriangleAlert size={24} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-body text-sm font-bold text-danger">Este pabellón requiere atención</p>
          <p className="mt-0.5 font-body text-sm text-text-secondary">Hay canchas con una cantidad de balones inferior a la asignada.</p>
          <button
            type="button"
            onClick={onAlternarDetalles}
            aria-expanded={verDetalles}
            className="mt-1 inline-flex items-center gap-1 font-body text-sm font-medium text-club underline"
          >
            Ver detalles
            <ChevronRight size={14} className={verDetalles ? 'rotate-90' : ''} aria-hidden="true" />
          </button>
        </div>
      </div>
      {verDetalles && (
        <div className="mt-2 flex flex-col gap-2 sm:pl-9">
          <ul className="list-disc pl-4 font-body text-xs text-ink">
            {resumen.faltantes.map((f) => (
              <li key={`${f.canchaId}-${f.tipo}`}>
                {f.canchaNombre}: {f.tipo} {f.disponibles} de {f.asignados} (faltan {f.faltan})
              </li>
            ))}
          </ul>
          {incidenciasBalones.length > 0 && (
            <div className="font-body text-xs text-ink">
              <p className="font-semibold">{incidenciasBalones.length === 1 ? 'Incidencia abierta' : 'Incidencias abiertas'}</p>
              <ul className="mt-1 flex flex-col gap-1">
                {incidenciasBalones.map((i) => (
                  <li key={i.id}>
                    {i.descripcion}
                    {nombreCancha(i.canchaId) && <span className="text-text-secondary"> ({nombreCancha(i.canchaId)})</span>}
                  </li>
                ))}
              </ul>
              {enlaceOperaciones && (
                <a href="/admin/operaciones?tipo=incidencia" className="mt-1 inline-block font-medium text-club underline">
                  Resolver en Operaciones
                </a>
              )}
              <p className="mt-1 text-text-secondary">Al resolver la incidencia, los balones vuelven a contar como disponibles.</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

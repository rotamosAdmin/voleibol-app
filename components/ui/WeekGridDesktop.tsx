import DiaColumnaCuadrante, { type CuadranteDia } from '@/components/ui/DiaColumnaCuadrante'
import { alturaTotalCuadrante, calcularEjeHorario, formatoHora, marcasHoraCuadrante, posicionVertical } from '@/lib/ejeHorarioCuadrante'

export type { CuadranteDia } from '@/components/ui/DiaColumnaCuadrante'

type WeekGridDesktopProps = {
  dias: CuadranteDia[]
  mensajeVacio?: string
}

/**
 * Cuadrícula semanal con eje horario real — ver docs/DESIGN.md §11. Un eje
 * de horas (16:30–01:00 por defecto, issue #203; ampliado si algún evento
 * de la semana cae fuera, bugfix #561) compartido por toda la semana
 * (columna de la izquierda); dentro de cada columna de día, los
 * entrenamientos se posicionan por su hora real, no agrupados por
 * pabellón — un hueco sin entrenamientos se ve como espacio vacío en su
 * franja horaria. Es el único componente con CSS específico permitido
 * fuera de components/ui (docs/DESIGN.md §11).
 *
 * Renombrado de GridCalendar (issue #219): es la mitad "escritorio" de
 * WeekGrid, junto a WeekGridMobile — mismo componente, mismo comportamiento,
 * usado también sin cambios desde app/admin/cuadrante (fuera de alcance de
 * la #219).
 */
export default function WeekGridDesktop({ dias, mensajeVacio }: WeekGridDesktopProps) {
  // Un único eje para las 7 columnas, ampliado si algún evento de la semana
  // cae fuera de 16:30–01:00 (bugfix #561).
  const eje = calcularEjeHorario(dias.flatMap((d) => d.eventos))
  const marcasHora = marcasHoraCuadrante(eje)
  const columnas = `3.5rem repeat(${dias.length}, minmax(0, 1fr))`

  return (
    <div className="rounded-lg border border-line">
      <div className="grid" style={{ gridTemplateColumns: columnas }}>
        <div className="rounded-tl-lg border-b border-line bg-surface" />
        {dias.map((dia, i) => (
          <div
            key={dia.fecha}
            className={`border-b border-l border-line px-2 py-2 ${i === dias.length - 1 ? 'rounded-tr-lg' : ''} ${
              dia.esHoy ? 'border-b-2 border-b-club bg-club/5' : 'bg-surface'
            }`}
          >
            {dia.etiqueta}
          </div>
        ))}
      </div>

      <div className="grid" style={{ gridTemplateColumns: columnas }}>
        <div className="relative bg-surface" style={{ height: alturaTotalCuadrante(eje) }}>
          {marcasHora.map((m) => (
            <span
              key={m}
              className="absolute right-1.5 -translate-y-1/2 font-body text-[11px] text-text-secondary"
              style={{ top: posicionVertical(m, eje) }}
            >
              {formatoHora(m)}
            </span>
          ))}
        </div>

        {dias.map((dia) => (
          <DiaColumnaCuadrante key={dia.fecha} dia={dia} eje={eje} className="border-l border-line" mensajeVacio={mensajeVacio} />
        ))}
      </div>
    </div>
  )
}

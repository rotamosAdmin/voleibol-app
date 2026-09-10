import { ReactNode } from 'react'
import { calcularCarrilesEventos } from '@/lib/calcularCarrilesEventos'

export type GridCalendarEvento = {
  id: string
  inicioMinutos: number
  finMinutos: number
  contenido: ReactNode
}

type GridCalendarDia = {
  fecha: string
  etiqueta: ReactNode
  esHoy?: boolean
  esFinDeSemana?: boolean
  eventos: GridCalendarEvento[]
}

type GridCalendarProps = {
  dias: GridCalendarDia[]
}

const PX_POR_HORA = 64
// Por las mañanas no hay entrenamientos — franja fija 16:30 a 01:00 (issue
// #203, comprobación manual). En minutos desde medianoche, sin envolver a
// 1440: el final (25:00) representa la 01:00 del día siguiente, igual que
// ya hacen inicioMinutos/finMinutos al construir cada evento.
const MINUTO_INICIO = 16 * 60 + 30
const MINUTO_FIN = 25 * 60
const TRAMA_FIN_DE_SEMANA =
  'repeating-linear-gradient(45deg, var(--color-line) 0, var(--color-line) 1px, transparent 1px, transparent 10px)'

function formatoHora(minutoDelDia: number): string {
  const m = ((minutoDelDia % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/**
 * Cuadrícula semanal con eje horario real — ver docs/DESIGN.md §11. Un eje
 * de horas fijo (16:30–01:00, issue #203) y compartido por toda la semana
 * (columna de la izquierda); dentro de cada columna de día, los
 * entrenamientos se posicionan por su hora real, no agrupados por
 * pabellón — un hueco sin entrenamientos se ve como espacio vacío en su
 * franja horaria. Es el único componente con CSS específico permitido
 * fuera de components/ui (docs/DESIGN.md §11).
 */
export default function GridCalendar({ dias }: GridCalendarProps) {
  const alturaTotal = (MINUTO_FIN - MINUTO_INICIO) * (PX_POR_HORA / 60)
  const columnas = `3.5rem repeat(${dias.length}, minmax(0, 1fr))`

  // Marcas de hora en punto dentro del rango — el rango empieza en :30, así
  // que la primera línea no está en el borde superior sino a los 30min.
  const marcasHora: number[] = []
  for (let m = Math.ceil(MINUTO_INICIO / 60) * 60; m <= MINUTO_FIN; m += 60) marcasHora.push(m)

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
        <div className="relative bg-surface" style={{ height: alturaTotal }}>
          {marcasHora.map((m) => (
            <span
              key={m}
              className="absolute right-1.5 -translate-y-1/2 font-body text-[11px] text-text-secondary"
              style={{ top: (m - MINUTO_INICIO) * (PX_POR_HORA / 60) }}
            >
              {formatoHora(m)}
            </span>
          ))}
        </div>

        {dias.map((dia) => {
          const carriles = calcularCarrilesEventos(dia.eventos)
          return (
            <div
              key={dia.fecha}
              className={`relative border-l border-line ${dia.esHoy ? 'bg-club/5' : 'bg-surface'}`}
              style={{
                height: alturaTotal,
                backgroundImage: dia.esFinDeSemana ? TRAMA_FIN_DE_SEMANA : undefined,
              }}
            >
              {marcasHora.map((m) => (
                <div
                  key={m}
                  className="absolute inset-x-0 border-t border-line"
                  style={{ top: (m - MINUTO_INICIO) * (PX_POR_HORA / 60) }}
                />
              ))}

              {dia.eventos.length === 0 ? (
                <p className="absolute inset-0 flex items-center justify-center px-2 text-center font-body text-sm text-text-secondary">
                  Sin entrenamientos.
                </p>
              ) : (
                dia.eventos.map((evento) => {
                  const { carril, totalCarriles, carrilesOcupados } = carriles.get(evento.id)!
                  const top = (evento.inicioMinutos - MINUTO_INICIO) * (PX_POR_HORA / 60)
                  const alto = (evento.finMinutos - evento.inicioMinutos) * (PX_POR_HORA / 60)
                  return (
                    <div
                      key={evento.id}
                      className="absolute p-0.5"
                      style={{
                        top,
                        // Sin Math.max con un mínimo: eso inflaba la caja
                        // más allá de la duración real sin mover `top`, y
                        // se comía el hueco (o llegaba a superponerse) con
                        // el siguiente entrenamiento en cualquier franja
                        // corta (issue #203, comprobación manual). La
                        // legibilidad en franjas cortas se consigue
                        // ajustando el contenido de TrainingCard, no
                        // inflando esta caja.
                        height: alto,
                        left: `${(carril / totalCarriles) * 100}%`,
                        // carrilesOcupados, no "1" a secas: un evento con
                        // poca compañía real no debe heredar el ancho
                        // estrecho de otra zona muy concurrida del mismo
                        // grupo conectado — ver calcularCarrilesEventos().
                        width: `${(carrilesOcupados / totalCarriles) * 100}%`,
                      }}
                    >
                      {evento.contenido}
                    </div>
                  )
                })
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

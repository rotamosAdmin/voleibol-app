import { ReactNode } from 'react'
import { calcularCarrilesEventos } from '@/lib/calcularCarrilesEventos'
import {
  ALTURA_TOTAL_CUADRANTE,
  PX_POR_HORA,
  TRAMA_FIN_DE_SEMANA,
  marcasHoraCuadrante,
  posicionVertical,
} from '@/lib/ejeHorarioCuadrante'

export type CuadranteEvento = {
  id: string
  inicioMinutos: number
  finMinutos: number
  contenido: ReactNode
}

export type CuadranteDia = {
  fecha: string
  etiqueta: ReactNode
  esHoy?: boolean
  esFinDeSemana?: boolean
  eventos: CuadranteEvento[]
}

type DiaColumnaCuadranteProps = {
  dia: CuadranteDia
  className?: string
  /** Texto de día sin eventos — issue #348: "Sin entrenamientos." deja de ser preciso cuando también se muestran partidos. */
  mensajeVacio?: string
}

/**
 * Contenido de un día del cuadrante: líneas de hora + entrenamientos
 * posicionados por carriles, nunca superpuestos (docs/DESIGN.md §10-11,
 * lib/calcularCarrilesEventos.ts). Compartido por WeekGridDesktop (7
 * columnas) y WeekGridMobile (1 columna, issue #219) para no duplicar ese
 * cálculo ni el eje horario entre las dos vistas.
 */
export default function DiaColumnaCuadrante({ dia, className = '', mensajeVacio = 'Sin entrenamientos.' }: DiaColumnaCuadranteProps) {
  const marcasHora = marcasHoraCuadrante()
  const carriles = calcularCarrilesEventos(dia.eventos)

  return (
    <div
      className={`relative ${dia.esHoy ? 'bg-club/5' : 'bg-surface'} ${className}`}
      style={{
        height: ALTURA_TOTAL_CUADRANTE,
        backgroundImage: dia.esFinDeSemana ? TRAMA_FIN_DE_SEMANA : undefined,
      }}
    >
      {marcasHora.map((m) => (
        <div key={m} className="absolute inset-x-0 border-t border-line" style={{ top: posicionVertical(m) }} />
      ))}

      {dia.eventos.length === 0 ? (
        <p className="absolute inset-0 flex items-center justify-center px-2 text-center font-body text-sm text-text-secondary">
          {mensajeVacio}
        </p>
      ) : (
        dia.eventos.map((evento) => {
          const { carril, totalCarriles, carrilesOcupados } = carriles.get(evento.id)!
          const top = posicionVertical(evento.inicioMinutos)
          const alto = (evento.finMinutos - evento.inicioMinutos) * (PX_POR_HORA / 60)
          return (
            <div
              key={evento.id}
              className="absolute p-0.5"
              style={{
                top,
                // Sin Math.max con un mínimo: eso inflaba la caja más allá
                // de la duración real sin mover `top`, y se comía el hueco
                // (o llegaba a superponerse) con el siguiente entrenamiento
                // en cualquier franja corta (issue #203, comprobación
                // manual).
                height: alto,
                left: `${(carril / totalCarriles) * 100}%`,
                // carrilesOcupados, no "1" a secas: ver
                // lib/calcularCarrilesEventos.ts.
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
}

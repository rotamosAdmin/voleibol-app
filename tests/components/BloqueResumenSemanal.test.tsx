import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import BloqueResumenSemanal from '@/components/resumen/BloqueResumenSemanal'
import type { ResumenSemanalDia } from '@/lib/resumen/obtenerResumenSemanal'
import type { EventoMiSemanaEntrenador } from '@/lib/entrenador/obtenerMiSemanaEntrenador'

const LETRAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']

function dia(i: number, extra: Partial<ResumenSemanalDia> = {}): ResumenSemanalDia {
  const fecha = `2025-09-${22 + i}`
  return { fecha, letra: LETRAS[i], diaNumero: String(22 + i), esHoy: false, entrenamientos: 0, partidos: 0, eventos: [], ...extra }
}

const EVENTOS_SABADO: EventoMiSemanaEntrenador[] = [
  { tipo: 'entrenamiento', eventoId: 'e1', horaInicio: '10:00', equipoNombre: 'Infantil A', rival: null, cancelado: false },
  { tipo: 'partido', eventoId: 'p1', horaInicio: '12:00', equipoNombre: 'Cadete Negro', rival: 'Leganés', cancelado: false },
  { tipo: 'partido', eventoId: 'p2', horaInicio: '18:00', equipoNombre: 'Juvenil Verde', rival: 'Torrejón', cancelado: true },
]

const DIAS = [
  dia(0, { esHoy: true, entrenamientos: 3 }),
  dia(1, { entrenamientos: 2 }),
  dia(2),
  dia(3),
  dia(4),
  dia(5, { entrenamientos: 1, partidos: 1, eventos: EVENTOS_SABADO }),
  dia(6, { partidos: 2 }),
]

function renderizar() {
  render(
    <BloqueResumenSemanal inicioSemana="2025-09-22" finSemana="2025-09-28" dias={DIAS} totalEntrenamientos={6} totalPartidos={3} />
  )
}

describe('BloqueResumenSemanal', () => {
  // Bugfix #618: los partidos se cuentan también en cada día, no solo en el total del pie.
  it('cada día muestra entrenamientos y partidos, también cuando son 0', () => {
    renderizar()

    const botones = screen.getAllByRole('button', { name: /partidos?$/ })
    expect(botones.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Lunes 22 SEP: 3 entrenamientos, 0 partidos',
      'Martes 23 SEP: 2 entrenamientos, 0 partidos',
      'Miércoles 24 SEP: 0 entrenamientos, 0 partidos',
      'Jueves 25 SEP: 0 entrenamientos, 0 partidos',
      'Viernes 26 SEP: 0 entrenamientos, 0 partidos',
      'Sábado 27 SEP: 1 entrenamiento, 1 partido',
      'Domingo 28 SEP: 0 entrenamientos, 2 partidos',
    ])
    expect(within(botones[6]).getByText('2')).toBeInTheDocument()
    expect(botones[0]).toHaveAttribute('aria-current', 'date')
    expect(screen.getByText('3 partidos')).toBeInTheDocument()
  })

  it('pulsar un día abre su detalle con los eventos, cancelados marcados', () => {
    renderizar()

    fireEvent.click(screen.getByRole('button', { name: /^Sábado 27 SEP/ }))

    const modal = screen.getByRole('dialog')
    expect(within(modal).getByText('Sábado 27 SEP')).toBeInTheDocument()
    expect(within(modal).getByText('2 eventos')).toBeInTheDocument()
    expect(within(modal).getByText(/Partido vs Leganés/)).toBeInTheDocument()
    expect(within(modal).getByText(/Partido vs Torrejón/)).toBeInTheDocument()
    expect(within(modal).getByText('Cancelado')).toBeInTheDocument()
    expect(within(modal).getByText(/Entrenamiento/)).toBeInTheDocument()
  })

  it('un día sin actividad muestra "Descanso" en el detalle', () => {
    renderizar()

    fireEvent.click(screen.getByRole('button', { name: /^Jueves 25 SEP/ }))

    expect(within(screen.getByRole('dialog')).getByText('Descanso')).toBeInTheDocument()
  })
})

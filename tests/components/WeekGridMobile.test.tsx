import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import WeekGridMobile from '@/components/ui/WeekGridMobile'
import type { CuadranteDia } from '@/components/ui/DiaColumnaCuadrante'

function diaDePrueba(fecha: string, etiqueta: string, esHoy = false): CuadranteDia {
  return { fecha, etiqueta, esHoy, eventos: [] }
}

const dias: CuadranteDia[] = [
  diaDePrueba('2026-09-07', 'Lun 7 sep'),
  diaDePrueba('2026-09-08', 'Mar 8 sep', true),
  diaDePrueba('2026-09-09', 'Mié 9 sep'),
]

function swipe(contenedor: HTMLElement, deltaX: number) {
  fireEvent.touchStart(contenedor, { touches: [{ clientX: 200 }] })
  fireEvent.touchEnd(contenedor, { changedTouches: [{ clientX: 200 + deltaX }] })
}

describe('WeekGridMobile', () => {
  it('empieza mostrando el día marcado como hoy', () => {
    render(<WeekGridMobile dias={dias} />)
    expect(screen.getByText('Mar 8 sep')).toBeInTheDocument()
  })

  it('la flecha siguiente avanza un día', async () => {
    render(<WeekGridMobile dias={dias} />)
    fireEvent.click(screen.getByRole('button', { name: 'Día siguiente' }))
    expect(screen.getByText('Mié 9 sep')).toBeInTheDocument()
  })

  it('la flecha anterior retrocede un día', async () => {
    render(<WeekGridMobile dias={dias} />)
    fireEvent.click(screen.getByRole('button', { name: 'Día anterior' }))
    expect(screen.getByText('Lun 7 sep')).toBeInTheDocument()
  })

  it('no cruza el límite de la semana cargada: el último día deshabilita "Día siguiente"', () => {
    render(<WeekGridMobile dias={dias} />)
    fireEvent.click(screen.getByRole('button', { name: 'Día siguiente' }))
    expect(screen.getByRole('button', { name: 'Día siguiente' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Día siguiente' }))
    expect(screen.getByText('Mié 9 sep')).toBeInTheDocument()
  })

  it('un swipe a la izquierda (arrastre negativo) avanza al día siguiente', () => {
    const { container } = render(<WeekGridMobile dias={dias} />)
    const zonaSwipe = container.querySelector('.grid') as HTMLElement
    swipe(zonaSwipe, -60)
    expect(screen.getByText('Mié 9 sep')).toBeInTheDocument()
  })

  it('un swipe a la derecha (arrastre positivo) retrocede al día anterior', () => {
    const { container } = render(<WeekGridMobile dias={dias} />)
    const zonaSwipe = container.querySelector('.grid') as HTMLElement
    swipe(zonaSwipe, 60)
    expect(screen.getByText('Lun 7 sep')).toBeInTheDocument()
  })

  it('un arrastre por debajo del umbral no cambia de día', () => {
    const { container } = render(<WeekGridMobile dias={dias} />)
    const zonaSwipe = container.querySelector('.grid') as HTMLElement
    swipe(zonaSwipe, -10)
    expect(screen.getByText('Mar 8 sep')).toBeInTheDocument()
  })
})

describe('WeekGridMobile · eje horario (bugfix #561)', () => {
  it('un partido de mañana se posiciona dentro del cuadrante, no con top negativo', () => {
    const diasConPartido: CuadranteDia[] = [
      {
        fecha: '2026-10-03',
        etiqueta: 'Sáb 3 oct',
        esHoy: true,
        eventos: [{ id: 'p1', inicioMinutos: 9 * 60 + 15, finMinutos: 11 * 60 + 15, contenido: 'Partido de mañana' }],
      },
    ]
    render(<WeekGridMobile dias={diasConPartido} />)
    const caja = screen.getByText('Partido de mañana')
    expect(parseFloat(caja.style.top)).toBeGreaterThanOrEqual(0)
    expect(screen.getByText('09:00')).toBeInTheDocument()
  })

  it('el eje es el de toda la semana: un día sin partidos de mañana también muestra esas horas', () => {
    const semana: CuadranteDia[] = [
      { fecha: '2026-09-28', etiqueta: 'Lun 28 sept', esHoy: true, eventos: [] },
      {
        fecha: '2026-10-03',
        etiqueta: 'Sáb 3 oct',
        eventos: [{ id: 'p1', inicioMinutos: 10 * 60, finMinutos: 12 * 60, contenido: 'Partido' }],
      },
    ]
    render(<WeekGridMobile dias={semana} />)
    expect(screen.getByText('Lun 28 sept')).toBeInTheDocument()
    expect(screen.getByText('10:00')).toBeInTheDocument()
  })
})

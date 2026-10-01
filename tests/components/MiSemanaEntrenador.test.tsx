import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import MiSemanaEntrenador from '@/components/entrenador/MiSemanaEntrenador'
import type { EventoMiSemanaEntrenador, MiSemanaEntrenador as DatosMiSemana } from '@/lib/entrenador/obtenerMiSemanaEntrenador'

function evento(
  tipo: EventoMiSemanaEntrenador['tipo'],
  horaInicio: string,
  equipoNombre: string,
  extra: Partial<EventoMiSemanaEntrenador> = {}
): EventoMiSemanaEntrenador {
  return {
    tipo,
    eventoId: `${equipoNombre}-${horaInicio}`,
    horaInicio,
    equipoNombre,
    rival: tipo === 'partido' ? 'Leganés' : null,
    cancelado: false,
    ...extra,
  }
}

// Semana del mockup (22-28 sep 2025), con el lunes como "hoy".
const SEMANA: DatosMiSemana = {
  inicioSemana: '2025-09-22',
  dias: [
    {
      fecha: '2025-09-22',
      esHoy: true,
      eventos: [evento('entrenamiento', '16:00', 'Infantil A'), evento('entrenamiento', '18:00', 'Juvenil Verde'), evento('entrenamiento', '20:00', 'Cadete Negro')],
    },
    { fecha: '2025-09-23', esHoy: false, eventos: [evento('entrenamiento', '16:30', 'Cadete Negro'), evento('partido', '19:00', 'Juvenil Verde', { rival: 'Torrejón' })] },
    { fecha: '2025-09-24', esHoy: false, eventos: [evento('partido', '10:00', 'Infantil A', { cancelado: true }), evento('entrenamiento', '17:00', 'Infantil A')] },
    { fecha: '2025-09-25', esHoy: false, eventos: [evento('entrenamiento', '16:00', 'Juvenil Verde')] },
    { fecha: '2025-09-26', esHoy: false, eventos: [evento('entrenamiento', '18:00', 'Cadete Negro')] },
    { fecha: '2025-09-27', esHoy: false, eventos: [evento('partido', '10:00', 'Infantil A'), evento('partido', '18:00', 'Cadete Negro')] },
    { fecha: '2025-09-28', esHoy: false, eventos: [] },
  ],
}

const SEMANA_SIGUIENTE: DatosMiSemana = {
  inicioSemana: '2025-09-29',
  dias: ['2025-09-29', '2025-09-30', '2025-10-01', '2025-10-02', '2025-10-03', '2025-10-04', '2025-10-05'].map((fecha) => ({
    fecha,
    esHoy: false,
    eventos: [],
  })),
}

describe('MiSemanaEntrenador', () => {
  it('muestra lunes a domingo con el número de eventos activos y resalta hoy', () => {
    render(<MiSemanaEntrenador semana={SEMANA} onCargarSemana={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Mi semana' })).toBeInTheDocument()
    const tarjetas = screen.getAllByRole('button', { name: /eventos?$/ })
    expect(tarjetas.map((t) => t.getAttribute('aria-label'))).toEqual([
      'Lunes 22 SEP: 3 eventos',
      'Martes 23 SEP: 2 eventos',
      'Miércoles 24 SEP: 1 evento', // el partido cancelado no cuenta
      'Jueves 25 SEP: 1 evento',
      'Viernes 26 SEP: 1 evento',
      'Sábado 27 SEP: 2 eventos',
      'Domingo 28 SEP: 0 eventos',
    ])
    expect(tarjetas[0]).toHaveAttribute('aria-current', 'date')
    expect(tarjetas[1]).not.toHaveAttribute('aria-current')
  })

  it('"Ver calendario completo" lleva al Cuadrante en esa semana', () => {
    render(<MiSemanaEntrenador semana={SEMANA} onCargarSemana={vi.fn()} />)

    expect(screen.getByRole('link', { name: /Ver calendario completo/ })).toHaveAttribute('href', '/entrenador/cuadrante?inicio=2025-09-22')
  })

  it('abre el detalle del día con todos sus eventos, incluidos los cancelados', () => {
    render(<MiSemanaEntrenador semana={SEMANA} onCargarSemana={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /^Miércoles 24 SEP/ }))

    const dialogo = screen.getByRole('dialog', { name: 'Miércoles 24 SEP' })
    expect(within(dialogo).getByText('1 evento')).toBeInTheDocument()
    expect(within(dialogo).getAllByRole('listitem')).toHaveLength(2)
    expect(within(dialogo).getByText('Cancelado')).toBeInTheDocument()
    expect(within(dialogo).getByText(/Partido vs Leganés/)).toBeInTheDocument()
  })

  it('un día sin actividad abre el detalle con el estado vacío', () => {
    render(<MiSemanaEntrenador semana={SEMANA} onCargarSemana={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /^Domingo 28 SEP/ }))

    expect(within(screen.getByRole('dialog')).getByText('Descanso')).toBeInTheDocument()
  })

  it('las flechas cargan la semana anterior/siguiente sin salir del bloque', async () => {
    const onCargarSemana = vi.fn().mockResolvedValue(SEMANA_SIGUIENTE)
    render(<MiSemanaEntrenador semana={SEMANA} onCargarSemana={onCargarSemana} />)

    fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }))

    expect(onCargarSemana).toHaveBeenCalledWith('2025-09-29')
    await waitFor(() => expect(screen.getByRole('button', { name: /^Lunes 29 SEP/ })).toBeInTheDocument())
    expect(screen.getByRole('link', { name: /Ver calendario completo/ })).toHaveAttribute('href', '/entrenador/cuadrante?inicio=2025-09-29')

    fireEvent.click(screen.getByRole('button', { name: 'Semana anterior' }))
    expect(onCargarSemana).toHaveBeenLastCalledWith('2025-09-22')
  })

  it('si no se puede cargar la semana, mantiene la actual y avisa', async () => {
    render(<MiSemanaEntrenador semana={SEMANA} onCargarSemana={vi.fn().mockResolvedValue(null)} />)

    fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar la semana')
    expect(screen.getByRole('button', { name: /^Lunes 22 SEP/ })).toBeInTheDocument()
  })
})

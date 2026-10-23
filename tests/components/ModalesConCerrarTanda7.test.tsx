import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ModalCompartirEntrenamiento from '@/app/admin/temporadas/[id]/equipos/[equipoId]/ModalCompartirEntrenamiento'
import ModalQuitarLiga from '@/app/admin/ligas/ModalQuitarLiga'
import GuardarEnCalendario from '@/components/partidos/GuardarEnCalendario'
import type { DatosEventoPartido } from '@/lib/partidos/eventoCalendario'

// Feature #782 (tanda 7, modales no inventariados de Ligas, Patrocinadores,
// Horarios y Partidos): la `X` cierra igual que su «Cancelar», y no mientras procesa.
function pulsarX() {
  fireEvent.click(screen.getAllByRole('button', { name: 'Cerrar' })[0])
}

describe('Tanda 7 de la X de cerrar (#782)', () => {
  it('ModalCompartirEntrenamiento: la X decide no compartir, como «Cancelar»', () => {
    const onDecision = vi.fn()
    render(
      <ModalCompartirEntrenamiento propuesta={{ horarioParejaId: 'h2', equipoNombre: 'Infantil B', diaSemana: 2, horaInicio: '18:00:00' }} onDecision={onDecision} />
    )
    pulsarX()
    expect(onDecision).toHaveBeenCalledWith(false)
  })

  it('ModalQuitarLiga (patrón de los modales de Ligas y Patrocinadores): cierra con la X, pero no mientras procesa', async () => {
    const onCerrar = vi.fn()
    let terminar: (r: { ok: false; error: string }) => void = () => {}
    const quitar = vi.fn(() => new Promise<{ ok: false; error: string }>((resolver) => (terminar = resolver)))
    const props = { titulo: 'Quitar club', pregunta: '¿Quitar?', quitar, onQuitado: vi.fn(), onCerrar }
    const { unmount } = render(<ModalQuitarLiga {...props} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
    unmount()

    onCerrar.mockClear()
    render(<ModalQuitarLiga {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Quitar' }))
    await screen.findByRole('button', { name: /…$/ })
    pulsarX()
    expect(onCerrar).not.toHaveBeenCalled()
    terminar({ ok: false, error: 'fallo' })
  })

  it('GuardarEnCalendario', () => {
    const partido = {
      id: 'p1',
      fechaHora: '2099-06-15T18:00:00+02:00',
      equipoNombre: 'Infantil A',
      rival: 'Club Rival',
    } as unknown as DatosEventoPartido
    render(<GuardarEnCalendario partido={partido} />)
    fireEvent.click(screen.getByRole('button', { name: /Guardar en calendario/ }))
    expect(screen.getByRole('dialog', { name: 'Guardar en calendario' })).toBeInTheDocument()
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

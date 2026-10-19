import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import ModalArbitrosLiga from '@/app/admin/ligas/ModalArbitrosLiga'

// Feature #875: asignar árbitros a una edición, jornada o partido desde la
// ventana de la competición. La Server Action se simula.

const guardar = vi.fn()
vi.mock('@/app/admin/ligas/arbitrosActions', () => ({
  guardarArbitrosDelObjetivoLiga: (...a: unknown[]) => guardar(...a),
}))

const ARBITROS = [
  { personaId: 'a-1', nombre: 'Ana Árbitra' },
  { personaId: 'a-2', nombre: 'Beto Referee' },
]

function modal(extra: Partial<Parameters<typeof ModalArbitrosLiga>[0]> = {}) {
  const props = { onGuardado: vi.fn(), onCerrar: vi.fn() }
  render(
    <ModalArbitrosLiga
      titulo="Árbitros de la jornada 2"
      nivel="jornada"
      objetivoId="j-2"
      arbitros={ARBITROS}
      seleccionados={['a-1']}
      heredados={[]}
      {...props}
      {...extra}
    />
  )
  return props
}

beforeEach(() => guardar.mockReset())

describe('ModalArbitrosLiga', () => {
  it('parte de los árbitros ya asignados y guarda la selección con el nivel y el objetivo', async () => {
    guardar.mockResolvedValue({ ok: true })
    const { onGuardado } = modal()

    expect(screen.getByLabelText('Ana Árbitra')).toBeChecked()
    expect(screen.getByLabelText('Beto Referee')).not.toBeChecked()

    fireEvent.click(screen.getByLabelText('Beto Referee'))
    fireEvent.click(screen.getByLabelText('Ana Árbitra'))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(guardar).toHaveBeenCalledWith('jornada', 'j-2', ['a-2']))
    await waitFor(() => expect(onGuardado).toHaveBeenCalledWith('Árbitros guardados.'))
  })

  it('permite dejar el objetivo sin árbitros propios', async () => {
    guardar.mockResolvedValue({ ok: true })
    modal()
    fireEvent.click(screen.getByLabelText('Ana Árbitra'))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(guardar).toHaveBeenCalledWith('jornada', 'j-2', []))
  })

  it('lista aparte, solo como información, quién lo cubre ya por un nivel superior', () => {
    modal({ heredados: [{ nombre: 'Carla Central', desde: 'Edición completa' }] })
    expect(screen.getByText('Ya lo cubren')).toBeInTheDocument()
    expect(screen.getByText('Carla Central · Edición completa')).toBeInTheDocument()
    expect(screen.queryByLabelText('Carla Central')).not.toBeInTheDocument()
  })

  it('muestra el error del servidor y no se cierra', async () => {
    guardar.mockResolvedValue({ ok: false, error: 'La temporada está cerrada.' })
    const { onGuardado } = modal()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('La temporada está cerrada.')
    expect(onGuardado).not.toHaveBeenCalled()
  })

  it('sin árbitros dados de alta lo explica y no deja guardar', () => {
    modal({ arbitros: [], seleccionados: [] })
    expect(screen.getByText(/Todavía no hay árbitros dados de alta/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
  })
})

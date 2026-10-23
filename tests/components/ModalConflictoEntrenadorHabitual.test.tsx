import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ModalConflictoEntrenadorHabitual from '@/app/admin/temporadas/[id]/equipos/[equipoId]/ModalConflictoEntrenadorHabitual'

// Aviso de "sesión de hoy ya reasignada" al cambiar el entrenador habitual
// (issue #79) — tres botones, tres decisiones distintas. Puramente de
// presentación (sin Supabase), pero es la pieza que sustituyó a los dos
// `confirm()` encadenados que el usuario consideró "demasiado trabajo";
// vale la pena fijar el contrato de qué decisión produce cada botón.
describe('ModalConflictoEntrenadorHabitual', () => {
  it('muestra el nombre de quien lleva hoy la sesión', () => {
    render(<ModalConflictoEntrenadorHabitual nombreActual="Marta Ruiz" onDecision={() => {}} />)
    expect(screen.getByText(/Marta Ruiz/)).toBeInTheDocument()
  })

  it('"Cambiar también esta sesión" decide aplicar y deshacer la reasignación', async () => {
    const onDecision = vi.fn()
    const usuario = userEvent.setup()
    render(<ModalConflictoEntrenadorHabitual nombreActual="Marta Ruiz" onDecision={onDecision} />)

    await usuario.click(screen.getByRole('button', { name: 'Cambiar también esta sesión' }))

    expect(onDecision).toHaveBeenCalledWith({ aplicar: true, deshacerReasignacion: true })
  })

  it('"Solo futuros entrenamientos" decide aplicar sin tocar la reasignación de hoy', async () => {
    const onDecision = vi.fn()
    const usuario = userEvent.setup()
    render(<ModalConflictoEntrenadorHabitual nombreActual="Marta Ruiz" onDecision={onDecision} />)

    await usuario.click(screen.getByRole('button', { name: 'Solo futuros entrenamientos' }))

    expect(onDecision).toHaveBeenCalledWith({ aplicar: true, deshacerReasignacion: false })
  })

  it('"Cancelar" decide no aplicar ningún cambio', async () => {
    const onDecision = vi.fn()
    const usuario = userEvent.setup()
    render(<ModalConflictoEntrenadorHabitual nombreActual="Marta Ruiz" onDecision={onDecision} />)

    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(onDecision).toHaveBeenCalledWith({ aplicar: false })
  })
})

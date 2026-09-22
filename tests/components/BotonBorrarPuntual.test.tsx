import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BotonBorrarPuntual from '@/app/admin/cuadrante/BotonBorrarPuntual'
import { borrarEntrenamientoPuntual } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/actions'

// Migrado a Server Action en la techdebt #118: el componente reutiliza
// borrarEntrenamientoPuntual() del módulo equipos
// (app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts) — es la misma
// operación (borrar un entrenamiento puntual por
// sesionId) que ya usa FilaEntrenamientoPuntual.tsx, sin duplicar la Server
// Action.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/temporadas/[id]/equipos/[equipoId]/actions', () => ({
  borrarEntrenamientoPuntual: vi.fn(),
}))

describe('BotonBorrarPuntual', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(borrarEntrenamientoPuntual).mockReset()
  })

  it('sin confirmar, no llama a la Server Action', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    render(<BotonBorrarPuntual sesionId="s1" balonesPerdidos={0} incidenciasAbiertas={0} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(confirm).toHaveBeenCalledWith('¿Borrar este entrenamiento puntual?')
    expect(borrarEntrenamientoPuntual).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('con balones perdidos e incidencias abiertas, avisa de que se pierde ese historial', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    render(<BotonBorrarPuntual sesionId="s1" balonesPerdidos={2} incidenciasAbiertas={1} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(confirm).toHaveBeenCalledWith(
      'Este entrenamiento tiene 2 balón(es) perdido(s) registrado(s) y 1 incidencia(s) abierta(s). Al borrarlo se perderá también ese historial. ¿Borrar de todas formas?'
    )
  })

  it('confirmado: llama a borrarEntrenamientoPuntual(sesionId) y refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(borrarEntrenamientoPuntual).mockResolvedValue({ ok: true })
    render(<BotonBorrarPuntual sesionId="s1" balonesPerdidos={0} incidenciasAbiertas={0} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(borrarEntrenamientoPuntual).toHaveBeenCalledWith('s1')
  })

  it('con error de la Server Action, muestra el mensaje y no refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(borrarEntrenamientoPuntual).mockResolvedValue({
      ok: false,
      error: 'No se ha podido borrar: fallo de red',
    })
    render(<BotonBorrarPuntual sesionId="s1" balonesPerdidos={0} incidenciasAbiertas={0} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(await screen.findByText('No se ha podido borrar: fallo de red')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})

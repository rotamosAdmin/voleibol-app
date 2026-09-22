import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ComponentProps } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilaEntrenamientoPuntual from '@/app/admin/temporadas/[id]/equipos/[equipoId]/FilaEntrenamientoPuntual'
import { borrarEntrenamientoPuntual } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/actions'

// Migrado a Server Action en la techdebt #118: el componente llama a
// borrarEntrenamientoPuntual() (app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts) en vez
// de al SDK de Supabase directamente. El aviso de "conflicto resuelto" por
// cada incidencia que la RPC deja resuelta ahora lo dispara la propia
// Server Action (llamando a notificarConflictoResuelto() directamente, sin
// pasar por /api/notificar-conflicto-resuelto) — deja de ser observable
// desde este test de componente.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/temporadas/[id]/equipos/[equipoId]/actions', () => ({
  borrarEntrenamientoPuntual: vi.fn(),
}))

type Props = ComponentProps<typeof FilaEntrenamientoPuntual>

const PROPS_BASE: Props = {
  sesionId: 'sesion-1',
  fechaHoraTexto: '05/09/2026 18:00–19:30',
  duracionMin: 90,
  nombreUbicacion: 'Benlliure · Pista 1',
  nombreEntrenador: 'Marta Ruiz',
  etiquetaTexto: 'Pendiente',
  etiquetaClase: 'bg-blue-50 text-blue-700',
  balonesPerdidos: 0,
  incidenciasAbiertas: 0,
}

function renderFila(props: Partial<typeof PROPS_BASE> = {}) {
  return render(<FilaEntrenamientoPuntual {...PROPS_BASE} {...props} />)
}

describe('FilaEntrenamientoPuntual — visualización', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(borrarEntrenamientoPuntual).mockReset()
  })

  it('muestra fecha/hora, duración, ubicación, entrenador y estado', () => {
    renderFila()
    expect(screen.getByText('05/09/2026 18:00–19:30')).toBeInTheDocument()
    expect(screen.getByText('90 min')).toBeInTheDocument()
    expect(screen.getByText('Benlliure · Pista 1')).toBeInTheDocument()
    expect(screen.getByText('Marta Ruiz')).toBeInTheDocument()
    expect(screen.getByText('Pendiente')).toBeInTheDocument()
  })

  it('sin duración, no muestra el badge', () => {
    renderFila({ duracionMin: null })
    expect(screen.queryByText(/min$/)).not.toBeInTheDocument()
  })
})

describe('FilaEntrenamientoPuntual — borrar', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(borrarEntrenamientoPuntual).mockReset()
  })

  it('sin balones perdidos ni incidencias, pide confirmación simple', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(confirm).toHaveBeenCalledWith('¿Borrar este entrenamiento puntual?')
    expect(borrarEntrenamientoPuntual).not.toHaveBeenCalled()
  })

  it('con balones perdidos e incidencias abiertas, refuerza el mensaje de confirmación', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    renderFila({ balonesPerdidos: 2, incidenciasAbiertas: 1 })

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(confirm).toHaveBeenCalledWith(
      'Este entrenamiento tiene 2 balón(es) perdido(s) registrado(s) y 1 incidencia(s) abierta(s). Al borrarlo se perderá también ese historial. ¿Borrar de todas formas?'
    )
  })

  it('sin confirmar, no llama a la Server Action', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(borrarEntrenamientoPuntual).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('camino feliz: llama a borrarEntrenamientoPuntual(sesionId) y refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(borrarEntrenamientoPuntual).mockResolvedValue({ ok: true })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    await screen.findByRole('button', { name: 'Borrar' })
    expect(borrarEntrenamientoPuntual).toHaveBeenCalledWith('sesion-1')
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('en error, muestra el mensaje y no refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(borrarEntrenamientoPuntual).mockResolvedValue({
      ok: false,
      error: 'No se ha podido borrar: fallo de red',
    })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(await screen.findByText('No se ha podido borrar: fallo de red')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})

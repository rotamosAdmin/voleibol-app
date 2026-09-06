import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilaEntrenamientoPuntual from '@/app/admin/equipos/[id]/FilaEntrenamientoPuntual'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'

const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

const PROPS_BASE = {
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
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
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
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('sin balones perdidos ni incidencias, pide confirmación simple', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(confirm).toHaveBeenCalledWith('¿Borrar este entrenamiento puntual?')
    expect(supabase.rpc).not.toHaveBeenCalled()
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

  it('sin confirmar, no llama a la RPC', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(supabase.rpc).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('camino feliz: borra vía RPC, avisa de cada incidencia resuelta y refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    supabase.encolarRpc({
      data: [{ incidencia_id: 'inc-1' }, { incidencia_id: 'inc-2' }],
      error: null,
    })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    await screen.findByRole('button', { name: 'Borrar' })
    expect(supabase.rpc).toHaveBeenCalledWith('borrar_entrenamiento_puntual', { p_sesion_id: 'sesion-1' })
    expect(routerRefresh).toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledWith(
      '/api/notificar-conflicto-resuelto',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ incidenciaId: 'inc-1' }) })
    )
    expect(fetch).toHaveBeenCalledWith(
      '/api/notificar-conflicto-resuelto',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ incidenciaId: 'inc-2' }) })
    )
  })

  it('sin incidencias resueltas, no envía ningún email', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    supabase.encolarRpc({ data: [], error: null })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(fetch).not.toHaveBeenCalled()
  })

  it('en error, muestra el mensaje y no refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    supabase.encolarRpc({ data: null, error: { message: 'fallo de red' } })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(await screen.findByText('No se ha podido borrar: fallo de red')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})

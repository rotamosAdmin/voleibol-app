import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BotonBorrarPuntual from '@/app/admin/cuadrante/BotonBorrarPuntual'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'

const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

describe('BotonBorrarPuntual', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('sin confirmar, no llama a la RPC', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    render(<BotonBorrarPuntual sesionId="s1" balonesPerdidos={0} incidenciasAbiertas={0} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(confirm).toHaveBeenCalledWith('¿Borrar este entrenamiento puntual?')
    expect(supabase.rpc).not.toHaveBeenCalled()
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

  it('confirmado: llama a borrar_entrenamiento_puntual y refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    supabase.encolarRpc({ data: [], error: null })
    render(<BotonBorrarPuntual sesionId="s1" balonesPerdidos={0} incidenciasAbiertas={0} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(supabase.rpc).toHaveBeenCalledWith('borrar_entrenamiento_puntual', { p_sesion_id: 's1' })
  })

  it('con incidencias resueltas al borrar, notifica cada una', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    supabase.encolarRpc({
      data: [{ incidencia_id: 'inc-1' }, { incidencia_id: 'inc-2' }],
      error: null,
    })
    render(<BotonBorrarPuntual sesionId="s1" balonesPerdidos={0} incidenciasAbiertas={2} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(fetch).toHaveBeenCalledWith(
      '/api/notificar-conflicto-resuelto',
      expect.objectContaining({ body: JSON.stringify({ incidenciaId: 'inc-1' }) })
    )
    expect(fetch).toHaveBeenCalledWith(
      '/api/notificar-conflicto-resuelto',
      expect.objectContaining({ body: JSON.stringify({ incidenciaId: 'inc-2' }) })
    )
  })

  it('con error de la RPC, muestra el mensaje y no refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    supabase.encolarRpc({ data: null, error: { message: 'fallo de red' } })
    render(<BotonBorrarPuntual sesionId="s1" balonesPerdidos={0} incidenciasAbiertas={0} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(await screen.findByText('No se ha podido borrar: fallo de red')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})

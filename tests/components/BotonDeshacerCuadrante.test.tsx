import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BotonDeshacerCuadrante from '@/app/entrenador/cuadrante/BotonDeshacerCuadrante'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'

const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

const CONTEXTO = {
  equipoNombre: 'Alevín A',
  pabellonNombre: 'Benlliure',
  canchaNombre: 'Pista 1',
  fechaHora: '2026-09-05T18:00:00+02:00',
  duracionMinutos: 90,
}

async function abrirYElegirMotivo(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(screen.getByRole('button', { name: 'Deshacer' }))
  await usuario.selectOptions(screen.getByRole('combobox'), 'cancelado_por_error')
}

describe('BotonDeshacerCuadrante', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('modo "sesion": llama a deshacer_cancelacion_entrenamiento y avisa de que el hueco ya no está libre', async () => {
    const usuario = userEvent.setup()
    render(<BotonDeshacerCuadrante objetivo={{ modo: 'sesion', sesionId: 's1' }} contexto={CONTEXTO} />)
    supabase.encolarRpc({ data: null, error: null })

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(supabase.rpc).toHaveBeenCalledWith('deshacer_cancelacion_entrenamiento', {
      p_sesion_id: 's1',
      p_motivo: 'cancelado_por_error',
    })
    expect(fetch).toHaveBeenCalledWith(
      '/api/notificar-hueco-ocupado',
      expect.objectContaining({ body: JSON.stringify({ ...CONTEXTO, motivo: 'cancelado_por_error' }) })
    )
  })

  it('modo "ocurrencia": llama a deshacer_cancelacion_ocurrencia', async () => {
    const usuario = userEvent.setup()
    render(
      <BotonDeshacerCuadrante
        objetivo={{ modo: 'ocurrencia', horarioId: 'h1', fecha: '2026-09-12' }}
        contexto={CONTEXTO}
      />
    )
    supabase.encolarRpc({ data: null, error: null })

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(supabase.rpc).toHaveBeenCalledWith('deshacer_cancelacion_ocurrencia', {
      p_horario_id: 'h1',
      p_fecha: '2026-09-12',
      p_motivo: 'cancelado_por_error',
    })
  })

  it('si ya se ha ocupado el hueco, muestra el error de la RPC y no avisa a nadie', async () => {
    const usuario = userEvent.setup()
    render(<BotonDeshacerCuadrante objetivo={{ modo: 'sesion', sesionId: 's1' }} contexto={CONTEXTO} />)
    supabase.encolarRpc({ data: null, error: { message: 'el hueco ya está ocupado' } })

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    expect(await screen.findByText(/el hueco ya está ocupado/)).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })
})

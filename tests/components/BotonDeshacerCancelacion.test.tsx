import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BotonDeshacerCancelacion from '@/app/entrenador/BotonDeshacerCancelacion'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'

// Cubre el criterio de aceptación original de la issue #68 para este
// componente. La issue, redactada sin acceso al repositorio, describía un
// comportamiento de "hueco libre"/"hueco ocupado" DENTRO del propio botón —
// mirando el código, esa decisión (mostrar este botón o el texto "Hueco
// ocupado" en su lugar) la toma el Server Component padre
// (app/entrenador/page.tsx), no `BotonDeshacerCancelacion.tsx`, que no
// recibe ningún prop de tipo `huecoLibre` y siempre renderiza el mismo
// botón. Los Server Components quedan fuera del alcance de esta capa de
// tests (ver docs/ARCHITECTURE.md, sección "Tests"), así que aquí se cubre
// el comportamiento real del propio componente: motivo obligatorio, RPC
// correcta y notificación del hueco vuelto a ocupar.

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
  await usuario.click(screen.getByRole('button', { name: 'Deshacer cancelación' }))
  await usuario.selectOptions(screen.getByRole('combobox'), 'cancelado_por_error')
}

describe('BotonDeshacerCancelacion', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('el botón OK está deshabilitado hasta elegir un motivo', async () => {
    const usuario = userEvent.setup()
    render(<BotonDeshacerCancelacion sesionId="s1" contexto={CONTEXTO} />)

    await usuario.click(screen.getByRole('button', { name: 'Deshacer cancelación' }))

    expect(screen.getByRole('button', { name: 'OK' })).toBeDisabled()
  })

  it('camino feliz: llama a deshacer_cancelacion_entrenamiento y avisa de que el hueco ya no está libre', async () => {
    const usuario = userEvent.setup()
    render(<BotonDeshacerCancelacion sesionId="s1" contexto={CONTEXTO} />)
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

  it('si ya se ha ocupado el hueco, muestra el error de la RPC y no avisa a nadie', async () => {
    const usuario = userEvent.setup()
    render(<BotonDeshacerCancelacion sesionId="s1" contexto={CONTEXTO} />)
    supabase.encolarRpc({ data: null, error: { message: 'el hueco ya está ocupado' } })

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    expect(await screen.findByText(/el hueco ya está ocupado/)).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('"Volver" cierra el selector sin llamar a la RPC', async () => {
    const usuario = userEvent.setup()
    render(<BotonDeshacerCancelacion sesionId="s1" contexto={CONTEXTO} />)

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Volver' }))

    expect(screen.getByRole('button', { name: 'Deshacer cancelación' })).toBeInTheDocument()
    expect(supabase.rpc).not.toHaveBeenCalled()
  })
})

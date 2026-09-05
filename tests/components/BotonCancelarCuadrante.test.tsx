import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BotonCancelarCuadrante from '@/app/entrenador/cuadrante/BotonCancelarCuadrante'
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
  await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))
  await usuario.selectOptions(screen.getByRole('combobox'), 'faltan_jugadores')
}

describe('BotonCancelarCuadrante', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('el botón OK está deshabilitado hasta elegir un motivo', async () => {
    const usuario = userEvent.setup()
    render(<BotonCancelarCuadrante objetivo={{ modo: 'sesion', sesionId: 's1' }} contexto={CONTEXTO} />)

    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByRole('button', { name: 'OK' })).toBeDisabled()
  })

  it('modo "sesion": llama a cancelar_entrenamiento con el motivo elegido', async () => {
    const usuario = userEvent.setup()
    render(<BotonCancelarCuadrante objetivo={{ modo: 'sesion', sesionId: 's1' }} contexto={CONTEXTO} />)
    supabase.encolarRpc({ data: [], error: null })

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(supabase.rpc).toHaveBeenCalledWith('cancelar_entrenamiento', {
      p_sesion_id: 's1',
      p_motivo: 'faltan_jugadores',
    })
  })

  it('modo "ocurrencia" (horario planificado aún sin sesión generada): llama a cancelar_ocurrencia_horario', async () => {
    const usuario = userEvent.setup()
    render(
      <BotonCancelarCuadrante
        objetivo={{ modo: 'ocurrencia', horarioId: 'h1', fecha: '2026-09-12' }}
        contexto={CONTEXTO}
      />
    )
    supabase.encolarRpc({ data: [], error: null })

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(supabase.rpc).toHaveBeenCalledWith('cancelar_ocurrencia_horario', {
      p_horario_id: 'h1',
      p_fecha: '2026-09-12',
      p_motivo: 'faltan_jugadores',
    })
  })

  it('tras cancelar, avisa del hueco libre y resuelve las incidencias devueltas por la RPC', async () => {
    const usuario = userEvent.setup()
    render(<BotonCancelarCuadrante objetivo={{ modo: 'sesion', sesionId: 's1' }} contexto={CONTEXTO} />)
    supabase.encolarRpc({ data: [{ incidencia_id: 'inc-1' }], error: null })

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(fetch).toHaveBeenCalledWith(
      '/api/notificar-conflicto-resuelto',
      expect.objectContaining({ body: JSON.stringify({ incidenciaId: 'inc-1' }) })
    )
    expect(fetch).toHaveBeenCalledWith(
      '/api/notificar-hueco-liberado',
      expect.objectContaining({ body: JSON.stringify({ ...CONTEXTO, motivo: 'faltan_jugadores' }) })
    )
  })

  it('si la RPC falla, muestra el error y no refresca ni avisa a nadie', async () => {
    const usuario = userEvent.setup()
    render(<BotonCancelarCuadrante objetivo={{ modo: 'sesion', sesionId: 's1' }} contexto={CONTEXTO} />)
    supabase.encolarRpc({ data: null, error: { message: 'la sesión ya está cancelada' } })

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    expect(await screen.findByText(/la sesión ya está cancelada/)).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })
})

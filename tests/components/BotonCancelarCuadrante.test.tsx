import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BotonCancelarCuadrante from '@/app/entrenador/cuadrante/BotonCancelarCuadrante'
import { cancelarCuadrante } from '@/app/entrenador/cuadrante/actions'

// Migrado a Server Action en la techdebt #118: el componente llama a
// cancelarCuadrante() (app/entrenador/cuadrante/actions.ts) en vez de al
// SDK de Supabase directamente. El aviso de "conflicto resuelto" y el de
// "hueco liberado" ahora los dispara la propia Server Action (llamando
// directamente a lib/notificarIncidencia.ts, sin fetch a sus rutas API) —
// dejan de ser observables desde este test de componente.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/entrenador/cuadrante/actions', () => ({
  cancelarCuadrante: vi.fn(),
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
    routerRefresh.mockClear()
    vi.mocked(cancelarCuadrante).mockReset()
  })

  it('el botón OK está deshabilitado hasta elegir un motivo', async () => {
    const usuario = userEvent.setup()
    render(<BotonCancelarCuadrante objetivo={{ modo: 'sesion', sesionId: 's1' }} contexto={CONTEXTO} />)

    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByRole('button', { name: 'OK' })).toBeDisabled()
  })

  it('modo "sesion": llama a cancelarCuadrante con el objetivo, motivo y contexto', async () => {
    const usuario = userEvent.setup()
    vi.mocked(cancelarCuadrante).mockResolvedValue({ ok: true })
    render(<BotonCancelarCuadrante objetivo={{ modo: 'sesion', sesionId: 's1' }} contexto={CONTEXTO} />)

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(cancelarCuadrante).toHaveBeenCalledWith(
      { modo: 'sesion', sesionId: 's1' },
      'faltan_jugadores',
      CONTEXTO,
      undefined
    )
  })

  it('modo "ocurrencia" (horario planificado aún sin sesión generada): llama con ese objetivo', async () => {
    const usuario = userEvent.setup()
    vi.mocked(cancelarCuadrante).mockResolvedValue({ ok: true })
    render(
      <BotonCancelarCuadrante
        objetivo={{ modo: 'ocurrencia', horarioId: 'h1', fecha: '2026-09-12' }}
        contexto={CONTEXTO}
      />
    )

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(cancelarCuadrante).toHaveBeenCalledWith(
      { modo: 'ocurrencia', horarioId: 'h1', fecha: '2026-09-12' },
      'faltan_jugadores',
      CONTEXTO,
      undefined
    )
  })

  it('si la Server Action falla, muestra el error y no refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(cancelarCuadrante).mockResolvedValue({
      ok: false,
      error: 'No se ha podido cancelar: la sesión ya está cancelada',
    })
    render(<BotonCancelarCuadrante objetivo={{ modo: 'sesion', sesionId: 's1' }} contexto={CONTEXTO} />)

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    expect(await screen.findByText(/la sesión ya está cancelada/)).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})

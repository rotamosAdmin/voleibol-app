import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BotonDeshacerCuadrante from '@/app/entrenador/cuadrante/BotonDeshacerCuadrante'
import TrainingCard from '@/components/ui/TrainingCard'
import { deshacerCancelacionCuadrante } from '@/app/entrenador/cuadrante/actions'

// Migrado a Server Action en la techdebt #118: el componente llama a
// deshacerCancelacionCuadrante() (app/entrenador/cuadrante/actions.ts) en
// vez de al SDK de Supabase directamente. El aviso de "hueco ocupado" ahora
// lo dispara la propia Server Action, sin fetch a su ruta API — deja de ser
// observable desde este test de componente.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/entrenador/cuadrante/actions', () => ({
  deshacerCancelacionCuadrante: vi.fn(),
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
    routerRefresh.mockClear()
    vi.mocked(deshacerCancelacionCuadrante).mockReset()
  })

  it('modo "sesion": llama a deshacerCancelacionCuadrante con objetivo, motivo y contexto', async () => {
    const usuario = userEvent.setup()
    vi.mocked(deshacerCancelacionCuadrante).mockResolvedValue({ ok: true })
    render(<BotonDeshacerCuadrante objetivo={{ modo: 'sesion', sesionId: 's1' }} contexto={CONTEXTO} />)

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(deshacerCancelacionCuadrante).toHaveBeenCalledWith(
      { modo: 'sesion', sesionId: 's1' },
      'cancelado_por_error',
      CONTEXTO,
      undefined
    )
  })

  it('modo "ocurrencia": llama con ese objetivo', async () => {
    const usuario = userEvent.setup()
    vi.mocked(deshacerCancelacionCuadrante).mockResolvedValue({ ok: true })
    render(
      <BotonDeshacerCuadrante
        objetivo={{ modo: 'ocurrencia', horarioId: 'h1', fecha: '2026-09-12' }}
        contexto={CONTEXTO}
      />
    )

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(deshacerCancelacionCuadrante).toHaveBeenCalledWith(
      { modo: 'ocurrencia', horarioId: 'h1', fecha: '2026-09-12' },
      'cancelado_por_error',
      CONTEXTO,
      undefined
    )
  })

  it('si ya se ha ocupado el hueco, muestra el error de la Server Action', async () => {
    const usuario = userEvent.setup()
    vi.mocked(deshacerCancelacionCuadrante).mockResolvedValue({
      ok: false,
      error: 'No se ha podido deshacer: el hueco ya está ocupado',
    })
    render(<BotonDeshacerCuadrante objetivo={{ modo: 'sesion', sesionId: 's1' }} contexto={CONTEXTO} />)

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    expect(await screen.findByText(/el hueco ya está ocupado/)).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  // Bugfix #687: la tarjeta cancelada del cuadrante lleva `opacity-60`, que
  // crea un stacking context — con el diálogo montado dentro, las tarjetas
  // pintadas después lo tapaban y no había forma de pulsar "OK".
  it('dentro de una TrainingCard cancelada, el diálogo se monta fuera de la tarjeta y deshace la cancelación', async () => {
    const usuario = userEvent.setup()
    vi.mocked(deshacerCancelacionCuadrante).mockResolvedValue({ ok: true })
    const { container } = render(
      <TrainingCard
        horaInicio="18:00"
        horaRango="18:00–19:30"
        equipoNombre="Alevín A"
        colorFondo="white"
        colorBorde="border-l-club"
        entrenadorEtiqueta="Principal: Ana"
        cancelada
        acciones={<BotonDeshacerCuadrante objetivo={{ modo: 'sesion', sesionId: 's1' }} contexto={CONTEXTO} />}
      />
    )

    await abrirYElegirMotivo(usuario)

    const dialogo = screen.getByRole('dialog', { name: 'Deshacer cancelación' })
    expect(container).not.toContainElement(dialogo)
    expect(dialogo.closest('.opacity-60')).toBeNull()

    await usuario.click(screen.getByRole('button', { name: 'OK' }))
    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    // El clic en el diálogo no llega a la tarjeta (no despliega su popover).
    expect(screen.getAllByRole('button', { expanded: false }).length).toBeGreaterThan(0)
  })
})

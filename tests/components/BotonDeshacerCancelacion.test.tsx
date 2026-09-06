import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BotonDeshacerCancelacion from '@/app/entrenador/BotonDeshacerCancelacion'
import { deshacerCancelacionCuadrante } from '@/app/entrenador/cuadrante/actions'

// Cubre el criterio de aceptación original de la issue #68 para este
// componente. La issue, redactada sin acceso al repositorio, describía un
// comportamiento de "hueco libre"/"hueco ocupado" DENTRO del propio botón —
// mirando el código, esa decisión (mostrar este botón o el texto "Hueco
// ocupado" en su lugar) la toma el Server Component padre
// (app/entrenador/page.tsx), no `BotonDeshacerCancelacion.tsx`, que no
// recibe ningún prop de tipo `huecoLibre` y siempre renderiza el mismo
// botón. Los Server Components quedan fuera del alcance de esta capa de
// tests (ver docs/ARCHITECTURE.md, sección "Tests"), así que aquí se cubre
// el comportamiento real del propio componente: motivo obligatorio, llamada
// correcta a la Server Action y su reacción al resultado.
//
// Migrado a Server Action en la techdebt #118: reutiliza directamente
// deshacerCancelacionCuadrante() del módulo cuadrante
// (app/entrenador/cuadrante/actions.ts, modo 'sesion') — es la misma
// operación exacta que ya usa BotonDeshacerCuadrante.tsx, sin duplicarla.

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
  await usuario.click(screen.getByRole('button', { name: 'Deshacer cancelación' }))
  await usuario.selectOptions(screen.getByRole('combobox'), 'cancelado_por_error')
}

describe('BotonDeshacerCancelacion', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(deshacerCancelacionCuadrante).mockReset()
  })

  it('el botón OK está deshabilitado hasta elegir un motivo', async () => {
    const usuario = userEvent.setup()
    render(<BotonDeshacerCancelacion sesionId="s1" contexto={CONTEXTO} />)

    await usuario.click(screen.getByRole('button', { name: 'Deshacer cancelación' }))

    expect(screen.getByRole('button', { name: 'OK' })).toBeDisabled()
  })

  it('camino feliz: llama a deshacerCancelacionCuadrante con modo "sesion" y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(deshacerCancelacionCuadrante).mockResolvedValue({ ok: true })
    render(<BotonDeshacerCancelacion sesionId="s1" contexto={CONTEXTO} />)

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(deshacerCancelacionCuadrante).toHaveBeenCalledWith(
      { modo: 'sesion', sesionId: 's1' },
      'cancelado_por_error',
      CONTEXTO
    )
  })

  it('si ya se ha ocupado el hueco, muestra el error de la Server Action', async () => {
    const usuario = userEvent.setup()
    vi.mocked(deshacerCancelacionCuadrante).mockResolvedValue({
      ok: false,
      error: 'No se ha podido deshacer: el hueco ya está ocupado',
    })
    render(<BotonDeshacerCancelacion sesionId="s1" contexto={CONTEXTO} />)

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    expect(await screen.findByText(/el hueco ya está ocupado/)).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('"Volver" cierra el selector sin llamar a la Server Action', async () => {
    const usuario = userEvent.setup()
    render(<BotonDeshacerCancelacion sesionId="s1" contexto={CONTEXTO} />)

    await abrirYElegirMotivo(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Volver' }))

    expect(screen.getByRole('button', { name: 'Deshacer cancelación' })).toBeInTheDocument()
    expect(deshacerCancelacionCuadrante).not.toHaveBeenCalled()
  })
})

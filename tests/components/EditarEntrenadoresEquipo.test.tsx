import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import EditarEntrenadoresEquipo from '@/app/admin/temporadas/[id]/equipos/[equipoId]/EditarEntrenadoresEquipo'
import { actualizarEntrenadoresEquipo } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/actions'
import { selectJuntoAEtiqueta } from './helpers/porEtiqueta'

// Migrado a Server Action en la techdebt #118: el componente llama a
// actualizarEntrenadoresEquipo() (app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts) en vez
// de al SDK de Supabase directamente.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/temporadas/[id]/equipos/[equipoId]/actions', () => ({
  actualizarEntrenadoresEquipo: vi.fn(),
}))

const ENTRENADORES = [
  { id: 'ent-1', nombre: 'Marta Ruiz' },
  { id: 'ent-2', nombre: 'Pedro Gómez' },
]

function renderComponente(props: Partial<Parameters<typeof EditarEntrenadoresEquipo>[0]> = {}) {
  return render(
    <EditarEntrenadoresEquipo
      equipoId="equipo-1"
      entrenadores={ENTRENADORES}
      principalActual="ent-1"
      segundoActual={null}
      {...props}
    />
  )
}

describe('EditarEntrenadoresEquipo', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(actualizarEntrenadoresEquipo).mockReset()
  })

  it('colapsado, solo muestra el botón de editar', () => {
    renderComponente()
    expect(screen.getByRole('button', { name: 'Editar entrenadores' })).toBeInTheDocument()
    expect(screen.queryByText('Entrenador principal')).not.toBeInTheDocument()
  })

  it('al expandir, precarga los valores actuales', async () => {
    const usuario = userEvent.setup()
    renderComponente({ principalActual: 'ent-1', segundoActual: 'ent-2' })
    await usuario.click(screen.getByRole('button', { name: 'Editar entrenadores' }))

    expect(selectJuntoAEtiqueta('Entrenador principal')).toHaveValue('ent-1')
    expect(selectJuntoAEtiqueta('Segundo entrenador')).toHaveValue('ent-2')
  })

  it('camino feliz: guarda el cambio y colapsa', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEntrenadoresEquipo).mockResolvedValue({ ok: true })
    renderComponente()
    await usuario.click(screen.getByRole('button', { name: 'Editar entrenadores' }))

    await usuario.selectOptions(selectJuntoAEtiqueta('Segundo entrenador'), 'ent-2')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await screen.findByRole('button', { name: 'Editar entrenadores' })
    expect(routerRefresh).toHaveBeenCalled()
    expect(actualizarEntrenadoresEquipo).toHaveBeenCalledWith('equipo-1', 'ent-1', 'ent-2')
  })

  it('al quitar un entrenador ("Sin asignar"), guarda con cadena vacía', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEntrenadoresEquipo).mockResolvedValue({ ok: true })
    renderComponente({ principalActual: 'ent-1', segundoActual: 'ent-2' })
    await usuario.click(screen.getByRole('button', { name: 'Editar entrenadores' }))

    await usuario.selectOptions(selectJuntoAEtiqueta('Segundo entrenador'), '')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await screen.findByRole('button', { name: 'Editar entrenadores' })
    expect(actualizarEntrenadoresEquipo).toHaveBeenCalledWith('equipo-1', 'ent-1', '')
  })

  it('en error, muestra el mensaje y no colapsa', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEntrenadoresEquipo).mockResolvedValue({
      ok: false,
      error: 'No se ha podido guardar: fallo de red',
    })
    renderComponente()
    await usuario.click(screen.getByRole('button', { name: 'Editar entrenadores' }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('No se ha podido guardar: fallo de red')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('cancelar colapsa sin guardar', async () => {
    const usuario = userEvent.setup()
    renderComponente()
    await usuario.click(screen.getByRole('button', { name: 'Editar entrenadores' }))
    await usuario.selectOptions(selectJuntoAEtiqueta('Segundo entrenador'), 'ent-2')

    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByRole('button', { name: 'Editar entrenadores' })).toBeInTheDocument()
    expect(actualizarEntrenadoresEquipo).not.toHaveBeenCalled()
  })
})

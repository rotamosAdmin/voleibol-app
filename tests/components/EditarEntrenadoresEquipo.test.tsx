import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import EditarEntrenadoresEquipo from '@/app/admin/equipos/[id]/EditarEntrenadoresEquipo'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'
import { selectJuntoAEtiqueta } from './helpers/porEtiqueta'

const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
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
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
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
    supabase.encolarFrom({ error: null })
    renderComponente()
    await usuario.click(screen.getByRole('button', { name: 'Editar entrenadores' }))

    await usuario.selectOptions(selectJuntoAEtiqueta('Segundo entrenador'), 'ent-2')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await screen.findByRole('button', { name: 'Editar entrenadores' })
    expect(routerRefresh).toHaveBeenCalled()

    const builderDelUpdate = supabase.from.mock.results[0].value
    expect(builderDelUpdate.update).toHaveBeenCalledWith({
      entrenador_principal_id: 'ent-1',
      entrenador_secundario_id: 'ent-2',
    })
    expect(builderDelUpdate.eq).toHaveBeenCalledWith('id', 'equipo-1')
  })

  it('al quitar un entrenador ("Sin asignar"), guarda null', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ error: null })
    renderComponente({ principalActual: 'ent-1', segundoActual: 'ent-2' })
    await usuario.click(screen.getByRole('button', { name: 'Editar entrenadores' }))

    await usuario.selectOptions(selectJuntoAEtiqueta('Segundo entrenador'), '')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await screen.findByRole('button', { name: 'Editar entrenadores' })
    const builderDelUpdate = supabase.from.mock.results[0].value
    expect(builderDelUpdate.update).toHaveBeenCalledWith(
      expect.objectContaining({ entrenador_secundario_id: null })
    )
  })

  it('en error, muestra el mensaje y no colapsa', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ error: { message: 'fallo de red' } })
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
    expect(supabase.from).not.toHaveBeenCalled()
  })
})

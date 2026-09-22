import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioEquipo from '@/app/admin/temporadas/[id]/equipos/FormularioEquipo'
import { crearEquipo } from '@/app/admin/temporadas/[id]/equipos/actions'
import { selectJuntoAEtiqueta, inputJuntoAEtiqueta } from './helpers/porEtiqueta'

// Migrado a Server Action en la techdebt #118: el componente llama a
// crearEquipo() (app/admin/temporadas/[id]/equipos/actions.ts) en vez de al SDK de Supabase
// directamente.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/temporadas/[id]/equipos/actions', () => ({
  crearEquipo: vi.fn(),
}))

async function rellenarFormulario(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(inputJuntoAEtiqueta('Nombre del equipo'), 'Infantil femenino A')
  await usuario.selectOptions(selectJuntoAEtiqueta('Tipo de liga'), 'federado')
  await usuario.selectOptions(selectJuntoAEtiqueta('Categoría'), 'infantil')
  await usuario.selectOptions(selectJuntoAEtiqueta('Género'), 'femenino')
}

describe('FormularioEquipo', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(crearEquipo).mockReset()
  })

  it('con campos incompletos, no llama a la Server Action y muestra el error', async () => {
    const usuario = userEvent.setup()
    render(<FormularioEquipo temporadaId="t1" />)

    await usuario.click(screen.getByRole('button', { name: 'Añadir equipo' }))

    expect(await screen.findByText('Completa nombre, tipo de liga, categoría y género.')).toBeInTheDocument()
    expect(crearEquipo).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('camino feliz: llama a crearEquipo, limpia el formulario y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(crearEquipo).mockResolvedValue({ ok: true })
    render(<FormularioEquipo temporadaId="t1" />)

    await rellenarFormulario(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Añadir equipo' }))

    await screen.findByRole('button', { name: 'Añadir equipo' })
    expect(routerRefresh).toHaveBeenCalled()
    expect(crearEquipo).toHaveBeenCalledWith('Infantil femenino A', 'federado', 'infantil', 'femenino', 't1')
    expect(inputJuntoAEtiqueta('Nombre del equipo')).toHaveValue('')
  })

  it('nombre duplicado (23505): muestra el mensaje específico que devuelve la Server Action', async () => {
    const usuario = userEvent.setup()
    vi.mocked(crearEquipo).mockResolvedValue({
      ok: false,
      error: 'Ya existe un equipo con ese nombre. Elige uno distinto.',
    })
    render(<FormularioEquipo temporadaId="t1" />)

    await rellenarFormulario(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Añadir equipo' }))

    expect(await screen.findByText('Ya existe un equipo con ese nombre. Elige uno distinto.')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('otro error: muestra el mensaje genérico con el detalle que devuelve la Server Action', async () => {
    const usuario = userEvent.setup()
    vi.mocked(crearEquipo).mockResolvedValue({
      ok: false,
      error: 'No se ha podido crear el equipo: fallo de red',
    })
    render(<FormularioEquipo temporadaId="t1" />)

    await rellenarFormulario(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Añadir equipo' }))

    expect(await screen.findByText('No se ha podido crear el equipo: fallo de red')).toBeInTheDocument()
  })
})

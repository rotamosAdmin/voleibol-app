import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioCancha from '@/app/admin/pabellones/FormularioCancha'
import { crearCancha } from '@/app/admin/pabellones/canchasActions'

// Migrado a Server Action en la techdebt #118: el componente llama a
// crearCancha() (app/admin/pabellones/actions.ts) en vez de al SDK de
// Supabase directamente.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/pabellones/canchasActions', () => ({
  crearCancha: vi.fn(),
}))

async function abrirFormulario(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(screen.getByRole('button', { name: '+ Añadir otra cancha' }))
}

describe('FormularioCancha', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(crearCancha).mockReset()
  })

  it('empieza colapsado, mostrando solo el botón para añadir', () => {
    render(<FormularioCancha pabellonId="pabellon-1" />)
    expect(screen.getByRole('button', { name: '+ Añadir otra cancha' })).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Cancha 3')).not.toBeInTheDocument()
  })

  it('sin nombre: muestra el error y no llama a la Server Action', async () => {
    const usuario = userEvent.setup()
    render(<FormularioCancha pabellonId="pabellon-1" />)

    await abrirFormulario(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByText('Ponle un nombre a la cancha.')).toBeInTheDocument()
    expect(crearCancha).not.toHaveBeenCalled()
  })

  it('alta correcta: llama a crearCancha y vuelve a colapsar el formulario', async () => {
    const usuario = userEvent.setup()
    vi.mocked(crearCancha).mockResolvedValue({ ok: true })
    render(<FormularioCancha pabellonId="pabellon-1" />)

    await abrirFormulario(usuario)
    await usuario.type(screen.getByPlaceholderText('Cancha 3'), 'Cancha 3')
    await usuario.type(screen.getByLabelText('Balones V4000'), '12')
    await usuario.click(screen.getByRole('button', { name: 'Añadir' }))

    await screen.findByRole('button', { name: '+ Añadir otra cancha' })
    expect(routerRefresh).toHaveBeenCalled()
    expect(crearCancha).toHaveBeenCalledWith('pabellon-1', 'Cancha 3', { v4000: 12, v5000: null })
  })

  it('si falla la Server Action: muestra el mensaje de error y no colapsa el formulario', async () => {
    const usuario = userEvent.setup()
    vi.mocked(crearCancha).mockResolvedValue({ ok: false, error: 'No se ha podido añadir: fallo de red' })
    render(<FormularioCancha pabellonId="pabellon-1" />)

    await abrirFormulario(usuario)
    await usuario.type(screen.getByPlaceholderText('Cancha 3'), 'Cancha 3')
    await usuario.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByText('No se ha podido añadir: fallo de red')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Cancha 3')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})

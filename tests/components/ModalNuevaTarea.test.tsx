import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ModalNuevaTarea from '@/app/admin/operaciones/ModalNuevaTarea'
import { crearTarea } from '@/app/admin/operaciones/actions'

// Issue #334: formulario de alta de una tarea, mismo patrón de mock de
// Server Action que ModalOperacion.test.tsx.
vi.mock('@/app/admin/operaciones/actions', () => ({
  crearTarea: vi.fn(),
}))

beforeEach(() => {
  vi.mocked(crearTarea).mockReset()
})

describe('ModalNuevaTarea', () => {
  it('con descripción vacía, no envía nada y muestra el error', async () => {
    const usuario = userEvent.setup()
    const onCreada = vi.fn()
    render(<ModalNuevaTarea onCreada={onCreada} />)

    await usuario.click(screen.getByRole('button', { name: 'Crear tarea' }))

    expect(await screen.findByText('Describe la tarea.')).toBeInTheDocument()
    expect(crearTarea).not.toHaveBeenCalled()
    expect(onCreada).not.toHaveBeenCalled()
  })

  it('con datos válidos, llama a crearTarea y avisa con onCreada', async () => {
    const usuario = userEvent.setup()
    const onCreada = vi.fn()
    vi.mocked(crearTarea).mockResolvedValue({ ok: true, id: 'tarea-1' })
    render(<ModalNuevaTarea onCreada={onCreada} />)

    await usuario.type(screen.getByLabelText('Descripción'), 'Comprar una red nueva')
    await usuario.selectOptions(screen.getByLabelText('Área responsable'), 'Material')
    await usuario.selectOptions(screen.getByLabelText('Prioridad'), 'Alta')
    await usuario.click(screen.getByRole('button', { name: 'Crear tarea' }))

    await waitFor(() => expect(onCreada).toHaveBeenCalled())
    expect(crearTarea).toHaveBeenCalledWith({ descripcion: 'Comprar una red nueva', areaResponsable: 'Material', prioridad: 'Alta' })
  })

  it('sin elegir prioridad, envía null', async () => {
    const usuario = userEvent.setup()
    vi.mocked(crearTarea).mockResolvedValue({ ok: true, id: 'tarea-1' })
    render(<ModalNuevaTarea onCreada={vi.fn()} />)

    await usuario.type(screen.getByLabelText('Descripción'), 'Revisar la sala de material')
    await usuario.click(screen.getByRole('button', { name: 'Crear tarea' }))

    await waitFor(() =>
      expect(crearTarea).toHaveBeenCalledWith(
        expect.objectContaining({ descripcion: 'Revisar la sala de material', prioridad: null })
      )
    )
  })

  it('con error del servidor, lo muestra y no llama a onCreada', async () => {
    const usuario = userEvent.setup()
    const onCreada = vi.fn()
    vi.mocked(crearTarea).mockResolvedValue({ ok: false, error: 'Solo un administrador puede hacer esto.' })
    render(<ModalNuevaTarea onCreada={onCreada} />)

    await usuario.type(screen.getByLabelText('Descripción'), 'Comprar una red nueva')
    await usuario.click(screen.getByRole('button', { name: 'Crear tarea' }))

    expect(await screen.findByText('Solo un administrador puede hacer esto.')).toBeInTheDocument()
    expect(onCreada).not.toHaveBeenCalled()
  })
})

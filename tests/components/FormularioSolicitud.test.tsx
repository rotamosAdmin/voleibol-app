import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioSolicitud from '@/app/entrenador/solicitud/nueva/FormularioSolicitud'
import { crearSolicitud } from '@/lib/operaciones/crearSolicitud'

// Issue #335: mismo patrón de mock de Server Action que ModalNuevaTarea.test.tsx.
// Reutilizado tal cual por app/familia/solicitud/nueva/page.tsx — no hace
// falta un segundo test, las props (volverHref/volverEtiqueta) son las
// únicas que varían entre entrenador y tutor.
vi.mock('@/lib/operaciones/crearSolicitud', () => ({
  crearSolicitud: vi.fn(),
}))

beforeEach(() => {
  vi.mocked(crearSolicitud).mockReset()
})

describe('FormularioSolicitud', () => {
  it('con descripción vacía, no envía nada y muestra el error', async () => {
    const usuario = userEvent.setup()
    render(<FormularioSolicitud volverHref="/entrenador" volverEtiqueta="Volver al inicio" />)

    await usuario.click(screen.getByRole('button', { name: 'Enviar solicitud' }))

    expect(await screen.findByText('Describe la solicitud.')).toBeInTheDocument()
    expect(crearSolicitud).not.toHaveBeenCalled()
  })

  it('camino feliz: llama a crearSolicitud y muestra la confirmación', async () => {
    const usuario = userEvent.setup()
    vi.mocked(crearSolicitud).mockResolvedValue({ ok: true })
    render(<FormularioSolicitud volverHref="/familia" volverEtiqueta="Volver a Familia" />)

    await usuario.type(screen.getByLabelText('Descripción'), 'Cambio de entrenamiento del martes')
    await usuario.click(screen.getByRole('button', { name: 'Enviar solicitud' }))

    expect(await screen.findByText('Solicitud enviada. Un administrador la revisará.')).toBeInTheDocument()
    expect(crearSolicitud).toHaveBeenCalledWith('Cambio de entrenamiento del martes')
    expect(screen.getByRole('link', { name: 'Volver' })).toHaveAttribute('href', '/familia')
  })

  it('con error del servidor, lo muestra y no confirma el envío', async () => {
    const usuario = userEvent.setup()
    vi.mocked(crearSolicitud).mockResolvedValue({ ok: false, error: 'Solo un entrenador o un tutor puede enviar una solicitud.' })
    render(<FormularioSolicitud volverHref="/entrenador" volverEtiqueta="Volver al inicio" />)

    await usuario.type(screen.getByLabelText('Descripción'), 'Cambio de entrenamiento')
    await usuario.click(screen.getByRole('button', { name: 'Enviar solicitud' }))

    expect(await screen.findByText('Solo un entrenador o un tutor puede enviar una solicitud.')).toBeInTheDocument()
    expect(screen.queryByText('Solicitud enviada. Un administrador la revisará.')).not.toBeInTheDocument()
  })

  it('muestra el enlace de vuelta recibido por props', () => {
    render(<FormularioSolicitud volverHref="/entrenador" volverEtiqueta="Volver al inicio" />)
    expect(screen.getByRole('link', { name: /Volver al inicio/ })).toHaveAttribute('href', '/entrenador')
  })
})

import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Modal from '@/components/ui/Modal'

// Bugfix #687: el diálogo se monta en document.body (portal), no dentro del
// contenedor desde el que se abre — si ese contenedor crea su propio stacking
// context (opacity, transform…), el z-50 del modal solo valía dentro de él.
describe('Modal', () => {
  it('se monta en document.body, fuera de un contenedor con opacidad', () => {
    const { container } = render(
      <div className="relative opacity-60">
        <Modal titulo="Prueba" onCerrar={() => {}}>
          <p>Contenido</p>
        </Modal>
      </div>
    )

    const dialogo = screen.getByRole('dialog', { name: 'Prueba' })
    expect(container).not.toContainElement(dialogo)
    expect(dialogo.closest('.opacity-60')).toBeNull()
    expect(document.body).toContainElement(dialogo)
  })

  it('un clic dentro del panel no sube al contenedor; uno en el fondo cierra sin subir', async () => {
    const usuario = userEvent.setup()
    const onCerrar = vi.fn()
    const alPulsarContenedor = vi.fn()
    render(
      <div onClick={alPulsarContenedor}>
        <Modal titulo="Prueba" onCerrar={onCerrar}>
          <p>Contenido</p>
        </Modal>
      </div>
    )

    await usuario.click(screen.getByText('Contenido'))
    expect(onCerrar).not.toHaveBeenCalled()
    expect(alPulsarContenedor).not.toHaveBeenCalled()

    await usuario.click(screen.getByRole('dialog').parentElement!)
    expect(onCerrar).toHaveBeenCalledTimes(1)
    expect(alPulsarContenedor).not.toHaveBeenCalled()
  })

  it('cierra con Escape', async () => {
    const usuario = userEvent.setup()
    const onCerrar = vi.fn()
    render(
      <Modal titulo="Prueba" onCerrar={onCerrar}>
        <p>Contenido</p>
      </Modal>
    )

    await usuario.keyboard('{Escape}')
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })
})

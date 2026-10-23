import { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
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

  // Techdebt #760: abierto por una actualización fuera de act() (p. ej. tras
  // un fetch, como la pregunta de WebPublicaClub), el diálogo ya está en el
  // DOM antes de que React ejecute los useEffect. Un Escape en ese hueco se
  // perdía: el test de WebPublicaClub fallaba de forma intermitente con el
  // equipo cargado. El MutationObserver pulsa Escape justo al insertarse.
  it('cierra con un Escape pulsado nada más aparecer el diálogo', async () => {
    const onCerrar = vi.fn()
    let abrir = () => {}
    function Abridor() {
      const [abierto, setAbierto] = useState(false)
      abrir = () => setAbierto(true)
      return abierto ? <Modal titulo="Prueba" onCerrar={onCerrar}><p>Contenido</p></Modal> : null
    }
    render(<Abridor />)

    // Como dentro de waitFor/findBy: React programa el render por su cuenta.
    const entorno = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    const actAnterior = entorno.IS_REACT_ACT_ENVIRONMENT
    entorno.IS_REACT_ACT_ENVIRONMENT = false
    try {
      const pulsado = new Promise<void>((resolve) => {
        const observador = new MutationObserver(() => {
          if (!document.querySelector('[role="dialog"]')) return
          observador.disconnect()
          fireEvent.keyDown(document, { key: 'Escape' })
          resolve()
        })
        observador.observe(document.body, { childList: true, subtree: true })
      })
      abrir()
      await pulsado
    } finally {
      entorno.IS_REACT_ACT_ENVIRONMENT = actAnterior
    }

    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('posicion "superior" (feature #741): anclado arriba, sin oscurecer el fondo, con cabecera propia', async () => {
    const usuario = userEvent.setup()
    const onCerrar = vi.fn()
    render(
      <Modal titulo="Filtros" onCerrar={onCerrar} posicion="superior" cabecera={<h2>Cabecera propia</h2>}>
        <p>Contenido</p>
      </Modal>
    )

    const dialogo = screen.getByRole('dialog', { name: 'Filtros' })
    expect(screen.getByText('Cabecera propia')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Filtros' })).not.toBeInTheDocument()
    expect(dialogo.parentElement).toHaveClass('items-start')
    expect(dialogo.parentElement).not.toHaveClass('bg-ink/40')

    await usuario.click(dialogo.parentElement!)
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('conCerrar (feature #741): botón "Cerrar" en la esquina; sin él, no hay botón', async () => {
    const usuario = userEvent.setup()
    const onCerrar = vi.fn()
    const { unmount } = render(
      <Modal titulo="Prueba" onCerrar={onCerrar} conCerrar>
        <p>Contenido</p>
      </Modal>
    )

    await usuario.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onCerrar).toHaveBeenCalledTimes(1)
    unmount()

    render(
      <Modal titulo="Prueba" onCerrar={() => {}}>
        <p>Contenido</p>
      </Modal>
    )
    expect(screen.queryByRole('button', { name: 'Cerrar' })).not.toBeInTheDocument()
  })

  // Feature #742: la leyenda de la clasificación se abre desde otro modal
  // («Ver completa», detalle de competición): Escape cierra solo el de arriba.
  it('con un modal abierto sobre otro, Escape cierra solo el de arriba', async () => {
    const usuario = userEvent.setup()
    const onCerrarFondo = vi.fn()

    function Anidados() {
      const [encima, setEncima] = useState(false)
      return (
        <Modal titulo="Fondo" onCerrar={onCerrarFondo}>
          <button type="button" onClick={() => setEncima(true)}>
            Abrir
          </button>
          {encima && (
            <Modal titulo="Encima" onCerrar={() => setEncima(false)}>
              <p>Leyenda</p>
            </Modal>
          )}
        </Modal>
      )
    }
    render(<Anidados />)
    await usuario.click(screen.getByRole('button', { name: 'Abrir' }))

    await usuario.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Encima' })).not.toBeInTheDocument()
    expect(onCerrarFondo).not.toHaveBeenCalled()

    await usuario.keyboard('{Escape}')
    expect(onCerrarFondo).toHaveBeenCalledTimes(1)
  })

  // Techdebt #905: foco, trampa de Tab, scroll del fondo y nombre accesible.
  describe('accesibilidad (techdebt #905)', () => {
    function ConBoton({ lateral = false }: { lateral?: boolean }) {
      const [abierto, setAbierto] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setAbierto(true)}>Abrir</button>
          {abierto && (
            <Modal titulo="Prueba" onCerrar={() => setAbierto(false)} conCerrar posicion={lateral ? 'lateral' : 'centro'}>
              <input aria-label="Primero" />
              <button type="button">Último</button>
            </Modal>
          )}
        </>
      )
    }

    it('al abrirse lleva el foco al primer control (no a la X) y al cerrarse lo devuelve al botón que lo abrió', async () => {
      const usuario = userEvent.setup()
      render(<ConBoton />)
      const abrir = screen.getByRole('button', { name: 'Abrir' })
      await usuario.click(abrir)
      expect(screen.getByLabelText('Primero')).toHaveFocus()

      await usuario.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(abrir).toHaveFocus()
    })

    it('sin controles, el foco va al propio diálogo', () => {
      render(<Modal titulo="Vacío" onCerrar={() => {}}><p>Solo texto</p></Modal>)
      expect(screen.getByRole('dialog', { name: 'Vacío' })).toHaveFocus()
    })

    it('respeta un autoFocus de su contenido', () => {
      render(
        <Modal titulo="Con autoFocus" onCerrar={() => {}}>
          <input aria-label="Uno" />
          <input aria-label="Dos" autoFocus />
        </Modal>,
      )
      expect(screen.getByLabelText('Dos')).toHaveFocus()
    })

    it('Tab y Mayús+Tab dan la vuelta dentro del diálogo', async () => {
      const usuario = userEvent.setup()
      render(<ConBoton />)
      await usuario.click(screen.getByRole('button', { name: 'Abrir' }))
      const cerrar = screen.getByRole('button', { name: 'Cerrar' })
      const ultimo = screen.getByRole('button', { name: 'Último' })

      await usuario.tab({ shift: true }) // desde el campo: sube a la X
      expect(cerrar).toHaveFocus()
      await usuario.tab({ shift: true }) // desde la primera: salta a la última
      expect(ultimo).toHaveFocus()
      await usuario.tab() // desde la última: vuelve a la primera
      expect(cerrar).toHaveFocus()
    })

    it('con un modal abierto sobre otro, el foco pasa al de arriba, el Tab no sale de él y al cerrarlo vuelve al botón', async () => {
      const usuario = userEvent.setup()
      function Anidados() {
        const [encima, setEncima] = useState(false)
        return (
          <Modal titulo="Fondo" onCerrar={() => {}}>
            <button type="button" onClick={() => setEncima(true)}>Abrir encima</button>
            {encima && (
              <Modal titulo="Encima" onCerrar={() => setEncima(false)}>
                <button type="button">De encima</button>
              </Modal>
            )}
          </Modal>
        )
      }
      render(<Anidados />)
      const abrir = screen.getByRole('button', { name: 'Abrir encima' })
      await usuario.click(abrir)
      expect(screen.getByRole('button', { name: 'De encima' })).toHaveFocus()
      await usuario.tab()
      expect(screen.getByRole('button', { name: 'De encima' })).toHaveFocus()

      await usuario.keyboard('{Escape}')
      expect(abrir).toHaveFocus()
    })

    it('bloquea el scroll de la página mientras está abierto y lo restaura al cerrar', async () => {
      const usuario = userEvent.setup()
      document.body.style.overflow = 'auto'
      render(<ConBoton />)
      await usuario.click(screen.getByRole('button', { name: 'Abrir' }))
      expect(document.body.style.overflow).toBe('hidden')
      await usuario.keyboard('{Escape}')
      expect(document.body.style.overflow).toBe('auto')
      document.body.style.overflow = ''
    })

    it('el panel lateral no bloquea el scroll ni es modal', async () => {
      const usuario = userEvent.setup()
      render(<ConBoton lateral />)
      await usuario.click(screen.getByRole('button', { name: 'Abrir' }))
      expect(document.body.style.overflow).not.toBe('hidden')
      expect(screen.getByRole('dialog', { name: 'Prueba' })).not.toHaveAttribute('aria-modal')
    })

    it('con cabecera propia y sin título, el diálogo se nombra con etiqueta', () => {
      render(<Modal etiqueta="Detalle del partido" onCerrar={() => {}} cabecera={<h2>Mi cabecera</h2>}><p>x</p></Modal>)
      expect(screen.getByRole('dialog', { name: 'Detalle del partido' })).toBeInTheDocument()
    })
  })
})

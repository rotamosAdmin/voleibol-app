import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import MenuUsuario from '@/components/ui/MenuUsuario'

// Feature #723: avatar de la cabecera con "Mi cuenta" y "Cerrar sesión".

const routerPush = vi.fn()
const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
}))

// Bugfix #802: la Server Action llega por `usuario.cerrarSesion`, no se importa.
const cerrarSesion = vi.fn<() => Promise<void>>()

const USUARIO = { nombre: 'Lucía Ruiz', iniciales: 'LR', rol: 'Deportista', hrefCuenta: '/deportista/cuenta', cerrarSesion }

const boton = () => screen.getByRole('button', { name: /Lucía Ruiz, Deportista/ })

beforeEach(() => {
  routerPush.mockClear()
  routerRefresh.mockClear()
  cerrarSesion.mockReset().mockResolvedValue(undefined)
})

describe('MenuUsuario', () => {
  it('muestra iniciales, nombre y rol, con el menú cerrado', () => {
    render(<MenuUsuario usuario={USUARIO} />)

    expect(boton()).toHaveTextContent('LR')
    expect(boton()).toHaveTextContent('Lucía Ruiz')
    expect(boton()).toHaveTextContent('Deportista')
    expect(boton()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('al pulsarlo abre "Mi cuenta" (de su área) y "Cerrar sesión", con el foco en la primera', async () => {
    const usuario = userEvent.setup()
    render(<MenuUsuario usuario={USUARIO} />)

    await usuario.click(boton())

    const opciones = screen.getAllByRole('menuitem')
    expect(opciones.map((o) => o.textContent)).toEqual(['Mi cuenta', 'Cerrar sesión'])
    expect(opciones[0]).toHaveAttribute('href', '/deportista/cuenta')
    expect(opciones[0]).toHaveFocus()
    expect(boton()).toHaveAttribute('aria-expanded', 'true')
  })

  it('las flechas recorren las opciones y Escape cierra devolviendo el foco', async () => {
    const usuario = userEvent.setup()
    render(<MenuUsuario usuario={USUARIO} />)

    boton().focus()
    await usuario.keyboard('{ArrowDown}')
    const [miCuenta, salir] = screen.getAllByRole('menuitem')
    expect(miCuenta).toHaveFocus()
    await usuario.keyboard('{ArrowDown}')
    expect(salir).toHaveFocus()
    await usuario.keyboard('{ArrowDown}')
    expect(miCuenta).toHaveFocus()
    await usuario.keyboard('{End}')
    expect(salir).toHaveFocus()

    await usuario.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(boton()).toHaveFocus()
  })

  it('un clic fuera lo cierra', async () => {
    const usuario = userEvent.setup()
    render(
      <div>
        <p>Fuera</p>
        <MenuUsuario usuario={USUARIO} />
      </div>
    )

    await usuario.click(boton())
    await usuario.click(screen.getByText('Fuera'))

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('elegir "Mi cuenta" lo cierra', async () => {
    const usuario = userEvent.setup()
    render(<MenuUsuario usuario={USUARIO} />)

    await usuario.click(boton())
    await usuario.click(screen.getByRole('menuitem', { name: 'Mi cuenta' }))

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('"Cerrar sesión" cierra la sesión y lleva al login', async () => {
    const usuario = userEvent.setup()
    render(<MenuUsuario usuario={USUARIO} />)

    await usuario.click(boton())
    await usuario.click(screen.getByRole('menuitem', { name: 'Cerrar sesión' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(cerrarSesion).toHaveBeenCalled()
    expect(routerPush).toHaveBeenCalledWith('/login')
  })
})

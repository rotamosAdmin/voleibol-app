import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PaginaNoEncontrada from '@/app/PaginaNoEncontrada'
import { registrarPaginaHuerfana } from '@/lib/operaciones/registrarPaginaHuerfana'

const routerPush = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush }),
  usePathname: () => '/esto-no-existe',
}))

vi.mock('@/lib/operaciones/registrarPaginaHuerfana', () => ({
  registrarPaginaHuerfana: vi.fn(),
}))

describe('PaginaNoEncontrada', () => {
  beforeEach(() => {
    routerPush.mockClear()
    vi.mocked(registrarPaginaHuerfana).mockReset().mockResolvedValue(undefined)
  })

  it('muestra el mensaje de página no encontrada reutilizando EmptyState', () => {
    render(<PaginaNoEncontrada />)

    expect(screen.getByText('Página no encontrada')).toBeInTheDocument()
    expect(screen.getByText('La página que buscas no existe o se ha movido.')).toBeInTheDocument()
  })

  it('al montar, registra la alerta una sola vez con la ruta actual', async () => {
    render(<PaginaNoEncontrada />)

    await waitFor(() => expect(registrarPaginaHuerfana).toHaveBeenCalledTimes(1))
    expect(registrarPaginaHuerfana).toHaveBeenCalledWith('/esto-no-existe')
  })

  it('el botón "Volver al inicio" navega a "/"', async () => {
    const usuario = userEvent.setup()
    render(<PaginaNoEncontrada />)

    await usuario.click(screen.getByRole('button', { name: 'Volver al inicio' }))

    expect(routerPush).toHaveBeenCalledWith('/')
  })
})

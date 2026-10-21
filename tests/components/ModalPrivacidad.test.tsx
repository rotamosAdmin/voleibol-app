import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BotonPrivacidad from '@/components/ui/BotonPrivacidad'
import AdminSidebar from '@/components/ui/AdminSidebar'
import BottomNav from '@/components/ui/BottomNav'

// Feature #863: la política de privacidad se abre en una modal con `X` desde
// todos los accesos de la app, no como una página que la sustituye.

const fetchMock = vi.fn()
const responder = (cuerpo: unknown, ok = true) => fetchMock.mockResolvedValue({ ok, json: async () => cuerpo })
vi.mock('next/navigation', () => ({ usePathname: () => '/admin' }))

// El texto llega por `next/dynamic` (techdebt #900): la primera vez se importa react-markdown.
const TEXTO_CARGADO = { timeout: 10_000 }

const POLITICA = { contenido: '## Responsable\n\nClub de prueba.', version: 3, vigenteDesde: '2026-10-01T10:00:00Z' }

describe('Política de privacidad en modal', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    responder(POLITICA)
  })

  it('el botón abre una modal con el texto, la versión y una X que la cierra', async () => {
    const user = userEvent.setup()
    render(<BotonPrivacidad>Política de privacidad</BotonPrivacidad>)

    await user.click(screen.getByRole('button', { name: 'Política de privacidad' }))

    const dialogo = screen.getByRole('dialog', { name: 'Política de privacidad' })
    expect(dialogo).toBeInTheDocument()
    expect(await screen.findByText('Club de prueba.', {}, TEXTO_CARGADO)).toBeInTheDocument()
    expect(screen.getByText(/Versión 3/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('Escape también la cierra', async () => {
    const user = userEvent.setup()
    render(<BotonPrivacidad>Abrir</BotonPrivacidad>)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    expect(await screen.findByText('Club de prueba.', {}, TEXTO_CARGADO)).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('sin política publicada muestra un estado vacío', async () => {
    responder(null)
    const user = userEvent.setup()
    render(<BotonPrivacidad>Abrir</BotonPrivacidad>)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))

    expect(await screen.findByText('Política no publicada')).toBeInTheDocument()
  })

  it('si la carga falla lo dice en lugar de quedarse cargando', async () => {
    fetchMock.mockRejectedValue(new Error('fallo'))
    const user = userEvent.setup()
    render(<BotonPrivacidad>Abrir</BotonPrivacidad>)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))

    expect(await screen.findByText('No se ha podido cargar')).toBeInTheDocument()
  })

  it('el sidebar lo ofrece como botón, no como enlace', async () => {
    const user = userEvent.setup()
    render(<AdminSidebar items={[{ href: '/privacidad', label: 'Privacidad', icon: <span />, modal: 'privacidad' }]} />)

    expect(screen.queryByRole('link', { name: /Privacidad/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Privacidad/ }))
    expect(screen.getByRole('dialog', { name: 'Política de privacidad' })).toBeInTheDocument()
  })

  it('el BottomNav lo ofrece como botón, no como enlace', async () => {
    const user = userEvent.setup()
    render(
      <BottomNav
        items={[
          { href: '/admin', label: 'Inicio', icon: <span /> },
          { href: '/privacidad', label: 'Privacidad', icon: <span />, modal: 'privacidad' },
        ]}
      />,
    )

    expect(screen.getByRole('link', { name: /Inicio/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Privacidad/ }))
    expect(screen.getByRole('dialog', { name: 'Política de privacidad' })).toBeInTheDocument()
  })
})

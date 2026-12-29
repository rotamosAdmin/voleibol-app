import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import AccionesMarcador from '@/components/partidos/AccionesMarcador'
import ProveedorMarcador from '@/components/partidos/ProveedorMarcador'

// Feature #1109: los botones del marcador en directo de un partido.

const consultar = vi.fn()
const anotar = vi.fn()
const partido = { id: 'p1', estado: 'confirmado', fechaHora: new Date().toISOString(), rival: 'Leganés' }
const URL_ANOTAR = 'https://marcador.example/#/anotar/1?k=clave'

function pintar(cambios: Partial<typeof partido> = {}) {
  return render(
    <ProveedorMarcador disponible consultar={consultar} anotar={anotar} recoger={vi.fn()} cronologia={vi.fn()}>
      <AccionesMarcador partido={{ ...partido, ...cambios }} />
    </ProveedorMarcador>
  )
}

function pestanaSimulada() {
  const pestana = { opener: window, closed: false, close: vi.fn(), location: { replace: vi.fn() } }
  const abrir = vi.spyOn(window, 'open').mockReturnValue(pestana as unknown as Window)
  return { pestana, abrir }
}

beforeEach(() => {
  vi.restoreAllMocks()
  consultar.mockReset().mockResolvedValue({ anotar: 'empezar', enlaceSeguir: null })
  anotar.mockReset().mockResolvedValue({ ok: true, url: URL_ANOTAR })
})

describe('AccionesMarcador', () => {
  it('sin proveedor (club sin marcador, web pública) no pinta nada', () => {
    const { container } = render(<AccionesMarcador partido={partido} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('no pregunta por un partido de otro día', async () => {
    const { container } = pintar({ fechaHora: new Date(Date.now() + 3 * 86_400_000).toISOString() })
    await act(async () => {})
    expect(consultar).not.toHaveBeenCalled()
    expect(container).toBeEmptyDOMElement()
  })

  it('«Anotar» abre la pestaña al pulsar y después la lleva al marcador', async () => {
    const { pestana, abrir } = pestanaSimulada()
    pintar()
    fireEvent.click(await screen.findByRole('button', { name: 'Anotar' }))

    expect(abrir).toHaveBeenCalledWith('', '_blank')
    await waitFor(() => expect(pestana.location.replace).toHaveBeenCalledWith(URL_ANOTAR))
    expect(pestana.opener).toBeNull()
  })

  it('en juego: «Seguir en directo» en otra pestaña y «Anotar yo»', async () => {
    consultar.mockResolvedValue({ anotar: 'relevo', enlaceSeguir: 'https://marcador.example/v/X' })
    pintar()
    const enlace = await screen.findByRole('link', { name: 'Seguir en directo' })
    expect(enlace).toHaveAttribute('href', 'https://marcador.example/v/X')
    expect(enlace).toHaveAttribute('target', '_blank')
    expect(screen.getByRole('button', { name: 'Anotar yo' })).toBeInTheDocument()
  })

  it('si el servidor lo rechaza, cierra la pestaña, lo explica y retira el botón', async () => {
    const { pestana } = pestanaSimulada()
    pintar()
    const boton = await screen.findByRole('button', { name: 'Anotar' })
    anotar.mockResolvedValue({ ok: false, error: 'Este partido ya tiene resultado.' })
    consultar.mockResolvedValue({ anotar: null, enlaceSeguir: null })
    fireEvent.click(boton)

    expect(await screen.findByRole('alert')).toHaveTextContent('Este partido ya tiene resultado.')
    expect(pestana.close).toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('button')).not.toBeInTheDocument())
  })

  it('si el navegador bloquea la pestaña, deja el enlace para abrirla', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    pintar()
    fireEvent.click(await screen.findByRole('button', { name: 'Anotar' }))
    expect(await screen.findByRole('link', { name: 'Abrir el marcador' })).toHaveAttribute('href', URL_ANOTAR)
  })

  it('al volver a la pantalla pregunta otra vez', async () => {
    pintar()
    await screen.findByRole('button', { name: 'Anotar' })
    consultar.mockResolvedValue({ anotar: 'relevo', enlaceSeguir: 'https://marcador.example/v/X' })
    fireEvent(document, new Event('visibilitychange'))
    expect(await screen.findByRole('link', { name: 'Seguir en directo' })).toBeInTheDocument()
  })
})

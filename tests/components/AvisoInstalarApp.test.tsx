import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import AvisoInstalarApp from '@/components/ui/AvisoInstalarApp'
import { CLAVE_AVISO_INSTALAR_DESCARTADO } from '@/lib/instalarApp'

// Feature #1020: aviso para instalar la aplicación en el móvil.

const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36'

const NOMBRE_REGION = 'Instalar la aplicación'

function preparar({ agente = CHROME_ANDROID, instalada = false }: { agente?: string; instalada?: boolean } = {}) {
  vi.stubGlobal('matchMedia', (consulta: string) => ({ matches: instalada && consulta.includes('standalone') }))
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agente)
}

function ofrecerInstalacion() {
  const prompt = vi.fn().mockResolvedValue(undefined)
  const evento = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt })
  act(() => {
    window.dispatchEvent(evento)
  })
  return { prompt, evento }
}

beforeEach(() => {
  localStorage.clear()
})

describe('AvisoInstalarApp', () => {
  it('no se ve hasta que el navegador ofrece instalar', () => {
    preparar()
    render(<AvisoInstalarApp />)

    expect(screen.queryByRole('region', { name: NOMBRE_REGION })).not.toBeInTheDocument()
  })

  it('en Android, «Instalar» lanza el aviso nativo y el banner desaparece', async () => {
    preparar()
    render(<AvisoInstalarApp />)
    const { prompt, evento } = ofrecerInstalacion()

    expect(evento.defaultPrevented).toBe(true)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Instalar' }))
    })

    expect(prompt).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('region', { name: NOMBRE_REGION })).not.toBeInTheDocument()
  })

  it('«Ahora no» lo oculta y lo recuerda', () => {
    preparar()
    render(<AvisoInstalarApp />)
    ofrecerInstalacion()

    fireEvent.click(screen.getByRole('button', { name: 'Ahora no' }))

    expect(screen.queryByRole('region', { name: NOMBRE_REGION })).not.toBeInTheDocument()
    expect(localStorage.getItem(CLAVE_AVISO_INSTALAR_DESCARTADO)).not.toBeNull()
  })

  it('descartado hace poco, no vuelve a aparecer en iOS', () => {
    preparar({ agente: SAFARI_IPHONE })
    localStorage.setItem(CLAVE_AVISO_INSTALAR_DESCARTADO, String(Date.now()))
    render(<AvisoInstalarApp />)

    expect(screen.queryByRole('region', { name: NOMBRE_REGION })).not.toBeInTheDocument()
  })

  it('en Safari de iOS explica cómo añadirla a la pantalla de inicio, sin botón «Instalar»', () => {
    preparar({ agente: SAFARI_IPHONE })
    render(<AvisoInstalarApp />)

    expect(screen.getByText(/Añadir a pantalla de inicio/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Instalar' })).not.toBeInTheDocument()
  })

  it('ya instalada (modo standalone), no se muestra', () => {
    preparar({ agente: SAFARI_IPHONE, instalada: true })
    render(<AvisoInstalarApp />)
    ofrecerInstalacion()

    expect(screen.queryByRole('region', { name: NOMBRE_REGION })).not.toBeInTheDocument()
  })

  it('solo es para móvil: el banner lleva md:hidden', () => {
    preparar()
    render(<AvisoInstalarApp />)
    ofrecerInstalacion()

    expect(screen.getByRole('region', { name: NOMBRE_REGION })).toHaveClass('md:hidden')
  })
})

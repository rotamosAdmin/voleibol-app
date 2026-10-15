import { describe, it, expect, afterEach, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import CarruselPatrocinadores, { DESLIZAMIENTO_MINIMO_PX, INTERVALO_CARRUSEL_MS } from '@/components/patrocinadores/CarruselPatrocinadores'
import PatrocinadoresLogin from '@/components/patrocinadores/PatrocinadoresLogin'
import PatrocinadoresPie from '@/components/patrocinadores/PatrocinadoresPie'
import { obtenerPatrocinadoresAMostrar } from '@/lib/obtenerPatrocinadores'
import type { Patrocinador, PatrocinadorVisible } from '@/lib/patrocinadores'

// Feature #813: patrocinadores activos bajo el formulario de login.
// Feature #815: la misma pieza en la franja del pie (`variante="pie"`).

vi.mock('@/lib/obtenerPatrocinadores', () => ({ obtenerPatrocinadoresAMostrar: vi.fn() }))
// Feature #819: fuera de una petición de Next, connection() no aplica.
vi.mock('next/server', () => ({ connection: vi.fn().mockResolvedValue(undefined) }))

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function patrocinador(n: number, extra: Partial<PatrocinadorVisible> = {}): PatrocinadorVisible {
  return { id: `p${n}`, nombre: `Patrocinador ${n}`, logoUrl: `/logo-${n}.png`, web: `https://p${n}.es`, destinoLogo: 'web', ...extra }
}

const lista = (n: number) => Array.from({ length: n }, (_, i) => patrocinador(i + 1))

/** `matchMedia` con las consultas que se cumplen. */
function simularMedios(cumplidas: string[]) {
  vi.stubGlobal('matchMedia', (consulta: string) => ({
    matches: cumplidas.includes(consulta),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

/** Grupo visible: el único que no es `inert`. */
function grupoVisible() {
  const grupos = screen.getAllByRole('group', { hidden: true })
  return grupos.find((g) => !g.hasAttribute('inert'))!
}

describe('CarruselPatrocinadores', () => {
  it('hasta cuatro: fila estática, sin puntos ni carrusel', () => {
    render(<CarruselPatrocinadores patrocinadores={lista(4)} />)

    const region = screen.getByRole('region', { name: 'Patrocinadores' })
    expect(region).not.toHaveAttribute('aria-roledescription')
    expect(within(region).getAllByRole('img')).toHaveLength(4)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('cada logotipo enlaza a su web en una pestaña nueva, de forma segura', () => {
    render(<CarruselPatrocinadores patrocinadores={[patrocinador(1)]} />)

    const enlace = screen.getByRole('link', { name: /Patrocinador 1/ })
    expect(enlace).toHaveAttribute('href', 'https://p1.es')
    expect(enlace).toHaveAttribute('target', '_blank')
    expect(enlace).toHaveAttribute('rel', 'noopener noreferrer')
    expect(enlace).toHaveTextContent('(se abre en una pestaña nueva)')
  })

  it('con «Al pulsar el logotipo: Nada», solo la imagen, sin enlace', () => {
    render(<CarruselPatrocinadores patrocinadores={[patrocinador(1, { destinoLogo: 'ninguno' })]} />)

    expect(screen.getByRole('img', { name: 'Patrocinador 1' })).toHaveAttribute('src', '/logo-1.png')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('más de cuatro: carrusel por grupos que avanza solo y vuelve al principio', () => {
    vi.useFakeTimers()
    render(<CarruselPatrocinadores patrocinadores={lista(6)} />)

    expect(screen.getByRole('region', { name: 'Patrocinadores' })).toHaveAttribute('aria-roledescription', 'carrusel')
    expect(grupoVisible()).toHaveAccessibleName('1 de 2')
    expect(within(grupoVisible()).getAllByRole('img')).toHaveLength(4)
    expect(screen.getByRole('button', { name: 'Grupo 1 de 2' })).toHaveAttribute('aria-current', 'true')

    act(() => vi.advanceTimersByTime(INTERVALO_CARRUSEL_MS))
    expect(grupoVisible()).toHaveAccessibleName('2 de 2')
    expect(within(grupoVisible()).getAllByRole('img')).toHaveLength(2)

    act(() => vi.advanceTimersByTime(INTERVALO_CARRUSEL_MS))
    expect(grupoVisible()).toHaveAccessibleName('1 de 2')
  })

  // jsdom no saca del árbol accesible lo `inert`: se comprueba el atributo,
  // que es lo que el navegador usa para sacar del tabulador sus enlaces.
  it('los grupos que no se ven son inert: sus enlaces no se alcanzan', () => {
    render(<CarruselPatrocinadores patrocinadores={lista(6)} />)

    const oculto = screen.getAllByRole('group', { hidden: true }).find((g) => g.hasAttribute('inert'))!
    expect(oculto).toHaveAccessibleName('2 de 2')
    expect(within(oculto).getAllByRole('link', { hidden: true })).toHaveLength(2)
    expect(within(grupoVisible()).getAllByRole('link')).toHaveLength(4)
  })

  it('se pausa con el ratón encima o el foco dentro, y sigue al salir', () => {
    vi.useFakeTimers()
    render(<CarruselPatrocinadores patrocinadores={lista(6)} />)
    const region = screen.getByRole('region', { name: 'Patrocinadores' })

    fireEvent.mouseEnter(region)
    act(() => vi.advanceTimersByTime(INTERVALO_CARRUSEL_MS * 2))
    expect(grupoVisible()).toHaveAccessibleName('1 de 2')
    fireEvent.mouseLeave(region)

    fireEvent.focus(screen.getAllByRole('link')[0])
    act(() => vi.advanceTimersByTime(INTERVALO_CARRUSEL_MS * 2))
    expect(grupoVisible()).toHaveAccessibleName('1 de 2')
    fireEvent.blur(screen.getAllByRole('link')[0])

    act(() => vi.advanceTimersByTime(INTERVALO_CARRUSEL_MS))
    expect(grupoVisible()).toHaveAccessibleName('2 de 2')
  })

  it('al elegir un grupo con los puntos, va a él y deja de avanzar solo', () => {
    vi.useFakeTimers()
    render(<CarruselPatrocinadores patrocinadores={lista(6)} />)

    fireEvent.click(screen.getByRole('button', { name: 'Grupo 2 de 2' }))
    expect(grupoVisible()).toHaveAccessibleName('2 de 2')
    expect(screen.getByRole('button', { name: 'Grupo 2 de 2' })).toHaveAttribute('aria-current', 'true')

    act(() => vi.advanceTimersByTime(INTERVALO_CARRUSEL_MS * 3))
    expect(grupoVisible()).toHaveAccessibleName('2 de 2')
  })

  it('con «reducir animaciones» no avanza solo, pero los puntos funcionan', () => {
    simularMedios(['(prefers-reduced-motion: reduce)', '(min-width: 640px)'])
    vi.useFakeTimers()
    render(<CarruselPatrocinadores patrocinadores={lista(6)} />)

    act(() => vi.advanceTimersByTime(INTERVALO_CARRUSEL_MS * 3))
    expect(grupoVisible()).toHaveAccessibleName('1 de 2')

    fireEvent.click(screen.getByRole('button', { name: 'Grupo 2 de 2' }))
    expect(grupoVisible()).toHaveAccessibleName('2 de 2')
  })

  /** Desliza un dedo en horizontal sobre la zona de logotipos. */
  function deslizar(dx: number, dy = 0) {
    const zona = grupoVisible().parentElement!.parentElement!
    fireEvent.touchStart(zona, { touches: [{ clientX: 200, clientY: 100 }] })
    fireEvent.touchEnd(zona, { changedTouches: [{ clientX: 200 + dx, clientY: 100 + dy }] })
  }

  it('deslizar a la izquierda pasa al grupo siguiente y a la derecha al anterior, sin dar la vuelta', () => {
    vi.useFakeTimers()
    render(<CarruselPatrocinadores patrocinadores={lista(10)} />)

    deslizar(-DESLIZAMIENTO_MINIMO_PX - 10)
    expect(grupoVisible()).toHaveAccessibleName('2 de 3')
    deslizar(-80)
    expect(grupoVisible()).toHaveAccessibleName('3 de 3')
    deslizar(-80)
    expect(grupoVisible()).toHaveAccessibleName('3 de 3')
    deslizar(80)
    expect(grupoVisible()).toHaveAccessibleName('2 de 3')

    // Tras deslizar deja de avanzar solo.
    act(() => vi.advanceTimersByTime(INTERVALO_CARRUSEL_MS * 3))
    expect(grupoVisible()).toHaveAccessibleName('2 de 3')
  })

  it('un recorrido corto o sobre todo vertical no cambia de grupo', () => {
    render(<CarruselPatrocinadores patrocinadores={lista(6)} />)

    deslizar(-(DESLIZAMIENTO_MINIMO_PX - 5))
    deslizar(-60, 120)
    expect(grupoVisible()).toHaveAccessibleName('1 de 2')
  })

  it('el toque que termina un deslizamiento no abre el enlace de debajo', () => {
    render(<CarruselPatrocinadores patrocinadores={lista(6)} />)
    const enlace = within(grupoVisible()).getAllByRole('link')[0]

    deslizar(-80)
    expect(fireEvent.click(enlace)).toBe(false)
    expect(fireEvent.click(enlace)).toBe(true)
  })

  it('en móvil (por debajo de sm) muestra como mucho dos a la vez', () => {
    simularMedios([])
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(343)
    render(<CarruselPatrocinadores patrocinadores={lista(3)} />)

    expect(screen.getByRole('region', { name: 'Patrocinadores' })).toHaveAttribute('aria-roledescription', 'carrusel')
    expect(within(grupoVisible()).getAllByRole('img')).toHaveLength(2)
    expect(screen.getAllByRole('button')).toHaveLength(2)
  })

  it('en escritorio, si el ancho no da para cuatro, muestra los que quepan', () => {
    simularMedios(['(min-width: 640px)'])
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(250)
    render(<CarruselPatrocinadores patrocinadores={lista(4)} />)

    expect(within(grupoVisible()).getAllByRole('img')).toHaveLength(3)
  })

  it('sin variante (login), logotipos de 56 px y 80 px desde sm', () => {
    render(<CarruselPatrocinadores patrocinadores={[patrocinador(1)]} />)

    expect(screen.getByRole('link').parentElement).toHaveClass('h-14', 'sm:h-20')
  })

  describe('variante «pie» (feature #815)', () => {
    it('logotipos más bajos: 40 px, 48 px desde sm y 32 px con poca altura de pantalla', () => {
      render(<CarruselPatrocinadores patrocinadores={[patrocinador(1)]} variante="pie" />)

      expect(screen.getByRole('link').parentElement).toHaveClass('h-10', 'sm:h-12', '[@media(max-height:500px)]:h-8')
    })

    it('en escritorio ancho, hasta ocho a la vez sin carrusel', () => {
      simularMedios(['(min-width: 640px)'])
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200)
      render(<CarruselPatrocinadores patrocinadores={lista(8)} variante="pie" />)

      expect(screen.getByRole('region', { name: 'Patrocinadores' })).not.toHaveAttribute('aria-roledescription')
      expect(screen.getAllByRole('img')).toHaveLength(8)
    })

    it('con nueve, carrusel de ocho y uno', () => {
      simularMedios(['(min-width: 640px)'])
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200)
      render(<CarruselPatrocinadores patrocinadores={lista(9)} variante="pie" />)

      expect(within(grupoVisible()).getAllByRole('img')).toHaveLength(8)
      expect(screen.getAllByRole('button')).toHaveLength(2)
    })

    it('en móvil, como mucho tres a la vez', () => {
      simularMedios([])
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(343)
      render(<CarruselPatrocinadores patrocinadores={lista(4)} variante="pie" />)

      expect(within(grupoVisible()).getAllByRole('img')).toHaveLength(3)
    })

    it('si el ancho no da, muestra los que quepan (96 px por logotipo)', () => {
      simularMedios(['(min-width: 640px)'])
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500)
      render(<CarruselPatrocinadores patrocinadores={lista(8)} variante="pie" />)

      expect(within(grupoVisible()).getAllByRole('img')).toHaveLength(5)
    })
  })
})

describe('PatrocinadoresLogin', () => {
  const completo = (n: number): Patrocinador => ({
    ...patrocinador(n),
    descripcion: null,
    direccion: null,
    personaContacto: null,
    email: `contacto@p${n}.es`,
    telefono: null,
    accionContacto: 'email',
    activo: true,
    orden: n,
  })

  it('pide solo los activos y pinta sus logotipos', async () => {
    vi.mocked(obtenerPatrocinadoresAMostrar).mockResolvedValue([completo(1), completo(2)])
    render(await PatrocinadoresLogin())

    expect(obtenerPatrocinadoresAMostrar).toHaveBeenCalled()
    expect(screen.getAllByRole('img')).toHaveLength(2)
  })

  it('sin patrocinadores activos no deja una sección vacía', async () => {
    vi.mocked(obtenerPatrocinadoresAMostrar).mockResolvedValue([])
    expect(await PatrocinadoresLogin()).toBeNull()
  })

  it('un error al cargarlos no rompe el login: no pinta nada', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(obtenerPatrocinadoresAMostrar).mockRejectedValue(new Error('sin conexión'))
    expect(await PatrocinadoresLogin()).toBeNull()
    expect(console.error).toHaveBeenCalled()
  })
})

describe('PatrocinadoresPie', () => {
  const completo = (n: number): Patrocinador => ({
    ...patrocinador(n),
    descripcion: null,
    direccion: null,
    personaContacto: null,
    email: null,
    telefono: null,
    accionContacto: 'ninguna',
    activo: true,
    orden: n,
  })

  it('pide solo los activos y los pinta en la franja, separada por una línea', async () => {
    vi.mocked(obtenerPatrocinadoresAMostrar).mockResolvedValue([completo(1), completo(2)])
    const { container } = render(await PatrocinadoresPie())

    expect(obtenerPatrocinadoresAMostrar).toHaveBeenCalled()
    expect(container.firstElementChild).toHaveClass('border-t', 'border-line')
    expect(screen.getAllByRole('img')).toHaveLength(2)
    expect(screen.getByRole('link', { name: /Patrocinador 1/ }).parentElement).toHaveClass('h-10')
  })

  it('sin patrocinadores activos no deja una franja vacía', async () => {
    vi.mocked(obtenerPatrocinadoresAMostrar).mockResolvedValue([])
    expect(await PatrocinadoresPie()).toBeNull()
  })

  it('un error al cargarlos no rompe la pantalla: no pinta nada', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(obtenerPatrocinadoresAMostrar).mockRejectedValue(new Error('sin conexión'))
    expect(await PatrocinadoresPie()).toBeNull()
    expect(console.error).toHaveBeenCalled()
  })
})

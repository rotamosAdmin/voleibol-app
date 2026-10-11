import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import WebPublicaClub from '@/components/webPublica/WebPublicaClub'
import { VERSION_FORMATO_WEB_PUBLICA, type DatosWebPublica } from '@/lib/webPublica/formato'
import { claveSeleccionEquipos, leerSeleccionEquipos } from '@/lib/webPublica/seleccionEquipos'
import { prefijoWebPublica } from '@/lib/competiciones/urlEscudo'
import { construirFechaHoraDeHoy } from '@/lib/zonaHoraria'
import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'

// Feature #728: web pública de partidos (rotamos.github.io/<slug>/) — carga
// `datos.json`, pregunta "todo el club o unos equipos" la primera vez y lo
// recuerda en el navegador.

const SLUG = 'cv-collado-villalba'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => `/${SLUG}/`,
}))

function partido(id: string, equipoId: string, equipoNombre: string): PartidoAdmin {
  return {
    id,
    eventoId: `e-${id}`,
    rival: `Rival de ${equipoNombre}`,
    esLocal: false,
    fechaHora: new Date(construirFechaHoraDeHoy('18:00')).toISOString(),
    fechaPorConfirmar: false,
    duracionMinutos: 90,
    estado: 'confirmado',
    equipoId,
    equipoNombre,
    tipoLiga: 'federado',
    categoria: 'cadete',
    competicionGrupo: 'A',
    tipoCompeticion: 'Federadas',
    jornada: '3',
    lugar: 'Pabellón rival',
    direccion: null,
    pabellonNombre: null,
    pabellonDireccion: null,
    canchaNombre: null,
    origen: 'manual',
    clubIdExterno: null,
    rivalClubIdExterno: null,
    proveedorCode: null,
    respuestaActual: null,
    convocatoria: null,
    setsFavor: null,
    setsContra: null,
    detalleSets: null,
    competicionEtiqueta: 'Federadas · cadete',
    resultadoSincronizable: false,
    entrenadorId: null,
    entrenadorNombre: null,
  } as PartidoAdmin
}

const DATOS: DatosWebPublica = {
  version: VERSION_FORMATO_WEB_PUBLICA,
  generadoEn: '2026-10-10T16:05:00.000Z',
  club: { nombre: 'Club Voleibol Collado Villalba', nombreCorto: 'CV Collado Villalba', escudoUrl: null, paleta: null },
  temporadaNombre: '2026-2027',
  equipos: [
    { id: 'eq-cadete', nombre: 'Cadete Negro' },
    { id: 'eq-infantil', nombre: 'Infantil Verde' },
  ],
  partidos: [partido('p-cadete', 'eq-cadete', 'Cadete Negro'), partido('p-infantil', 'eq-infantil', 'Infantil Verde')],
  clasificaciones: [],
}

function servir(respuesta: Partial<Response> & { json?: () => Promise<unknown> }) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => DATOS, ...respuesta }))
}

beforeEach(() => {
  window.localStorage.clear()
  window.history.replaceState(null, '', `/${SLUG}/`)
  servir({})
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function filas(): string[] {
  return screen.queryAllByRole('listitem').map((li) => li.textContent ?? '')
}

describe('WebPublicaClub', () => {
  it('carga datos.json de la carpeta del club, sin caché, y pinta la cabecera y "Actualizado el …" en hora de Madrid', async () => {
    window.localStorage.setItem(claveSeleccionEquipos(SLUG), JSON.stringify({ modo: 'club' }))
    render(<WebPublicaClub slug={SLUG} pagina="partidos" />)

    expect(screen.getByRole('status')).toHaveTextContent('Cargando')
    expect(await screen.findByText('Actualizado el 10/10/2026 a las 18:05')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('datos.json', { cache: 'no-cache' })
    expect(document.title).toBe('Club Voleibol Collado Villalba · Partidos')
  })

  it('bajo "Actualizado el …", el logo de Rotamos con enlace de correo, sin "Powered by" (feature #743)', async () => {
    window.localStorage.setItem(claveSeleccionEquipos(SLUG), JSON.stringify({ modo: 'club' }))
    render(<WebPublicaClub slug={SLUG} pagina="clasificacion" />)

    const enlace = await screen.findByRole('link', { name: 'Rotamos' })
    expect(screen.queryByText(/Powered by/)).not.toBeInTheDocument()
    expect(enlace).toHaveAttribute('href', 'mailto:rotamos.sin.falta@gmail.com')
    expect(within(enlace).getByRole('img', { name: 'Rotamos' }).getAttribute('src')).toMatch(/Rotamos_logo_pie.png/)
  })

  it('la primera vez pregunta; con "Todo el club" ve todos los equipos y no vuelve a preguntar', async () => {
    const { unmount } = render(<WebPublicaClub slug={SLUG} pagina="partidos" />)

    expect(await screen.findByRole('dialog', { name: '¿Qué quieres consultar?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ver partidos' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(filas().some((f) => f.includes('Cadete Negro'))).toBe(true)
    expect(filas().some((f) => f.includes('Infantil Verde'))).toBe(true)
    unmount()

    render(<WebPublicaClub slug={SLUG} pagina="partidos" />)
    await screen.findByText(/Actualizado el/)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('con un equipo concreto, solo sus partidos y solo él en el filtro "Equipo"; se recuerda', async () => {
    render(<WebPublicaClub slug={SLUG} pagina="partidos" />)
    await screen.findByRole('dialog')

    fireEvent.click(screen.getByRole('radio', { name: 'Uno o varios equipos' }))
    expect(screen.getByRole('button', { name: 'Ver partidos' })).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Infantil Verde' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ver partidos' }))

    expect(filas().some((f) => f.includes('Infantil Verde'))).toBe(true)
    expect(filas().some((f) => f.includes('Cadete Negro'))).toBe(false)
    const equipo = screen.getByText('Equipo', { selector: 'span' }).parentElement!.querySelector('select')!
    expect([...equipo.options].map((o) => o.text)).toEqual(['Todos', 'Infantil Verde'])
    expect(leerSeleccionEquipos(SLUG, ['eq-cadete', 'eq-infantil'])).toEqual({ modo: 'equipos', ids: ['eq-infantil'] })
  })

  it('"Cambiar equipos" vuelve a abrir la elección con la actual marcada', async () => {
    window.localStorage.setItem(claveSeleccionEquipos(SLUG), JSON.stringify({ modo: 'equipos', ids: ['eq-cadete'] }))
    render(<WebPublicaClub slug={SLUG} pagina="partidos" />)
    await screen.findByText(/Actualizado el/)

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar equipos' }))

    expect(screen.getByRole('radio', { name: 'Uno o varios equipos' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Cadete Negro' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Infantil Verde' })).not.toBeChecked()
  })

  it('si los equipos recordados ya no existen (otra temporada), vuelve a preguntar', async () => {
    window.localStorage.setItem(claveSeleccionEquipos(SLUG), JSON.stringify({ modo: 'equipos', ids: ['equipo-de-otra-temporada'] }))
    render(<WebPublicaClub slug={SLUG} pagina="partidos" />)

    expect(await screen.findByRole('dialog', { name: '¿Qué quieres consultar?' })).toBeInTheDocument()
  })

  it('cerrar la pregunta sin elegir muestra todo el club sin guardar nada', async () => {
    render(<WebPublicaClub slug={SLUG} pagina="partidos" />)
    await screen.findByRole('dialog')

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(filas().some((f) => f.includes('Cadete Negro'))).toBe(true)
    expect(window.localStorage.getItem(claveSeleccionEquipos(SLUG))).toBeNull()
  })

  it('un datos.json de otra versión muestra "Datos en actualización"; sin conexión, un error', async () => {
    servir({ json: async () => ({ ...DATOS, version: VERSION_FORMATO_WEB_PUBLICA + 1 }) })
    const { unmount } = render(<WebPublicaClub slug={SLUG} pagina="partidos" />)
    expect(await screen.findByText('Datos en actualización')).toBeInTheDocument()
    unmount()

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('sin red')))
    render(<WebPublicaClub slug={SLUG} pagina="partidos" />)
    expect(await screen.findByText('No se han podido cargar los datos')).toBeInTheDocument()
  })

  it('sin localStorage (navegador que lo bloquea) funciona igual y pregunta en cada visita', async () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    try {
      render(<WebPublicaClub slug={SLUG} pagina="partidos" />)
      await screen.findByRole('dialog')
      fireEvent.click(screen.getByRole('button', { name: 'Ver partidos' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(filas().some((f) => f.includes('Cadete Negro'))).toBe(true)
    } finally {
      getItem.mockRestore()
      setItem.mockRestore()
    }
  })

  it('pestaña Clasificación: lee datos.json de la carpeta del club, un nivel por encima', async () => {
    window.history.replaceState(null, '', `/${SLUG}/clasificacion/`)
    window.localStorage.setItem(claveSeleccionEquipos(SLUG), JSON.stringify({ modo: 'club' }))
    expect(prefijoWebPublica()).toBe('../')

    render(<WebPublicaClub slug={SLUG} pagina="clasificacion" />)

    expect(await screen.findByText('Todavía no hay datos de clasificación para estos equipos.')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('../datos.json', { cache: 'no-cache' })
  })
})

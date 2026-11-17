import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import PartidosExplorer from '@/components/partidos/PartidosExplorer'
import { actualizarResultadoPartidoAction } from '@/app/admin/temporadas/competicionesSincronizacionActions'
import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import type { ClasificacionDeEquipo, FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import { construirFechaHora, construirFechaHoraDeHoy, fechaHoyEnZonaClub, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { resolverIntervaloPartidos, textoIntervaloPartidos, type IntervaloResuelto } from '@/lib/partidos/intervaloPartidos'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// Módulo Partidos: Admin (feature #632) y Entrenador (feature #704, mockup
// docs/mockups/matches/Partidos_Entrenador_Desktop.png) — vista general con
// disputados y pendientes juntos y la clasificación a la derecha.

const refresh = vi.fn()
const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push }),
}))

vi.mock('@/app/admin/temporadas/competicionesSincronizacionActions', () => ({
  actualizarResultadoPartidoAction: vi.fn(),
}))

beforeEach(() => {
  vi.mocked(actualizarResultadoPartidoAction).mockReset()
  refresh.mockReset()
  push.mockReset()
  window.history.replaceState(null, '', '/admin/partidos')
})

function partido(extra: Partial<PartidoAdmin> = {}): PartidoAdmin {
  return {
    id: 'p1',
    eventoId: 'e1',
    rival: 'Leganés',
    esLocal: true,
    fechaHora: construirFechaHora(zona, '2031-10-08', '18:00'),
    duracionMinutos: 90,
    estado: 'confirmado',
    equipoId: 'eq-cadete',
    equipoNombre: 'Cadete Negro',
    tipoLiga: 'federado',
    categoria: 'cadete',
    competicionGrupo: 'A',
    tipoCompeticion: 'Federadas',
    jornada: '3',
    lugar: null,
    direccion: null,
    pabellonNombre: 'Príncipe de Asturias',
    pabellonDireccion: null,
    canchaNombre: 'Cancha 1',
    origen: 'manual',
    clubIdExterno: null,
    rivalClubIdExterno: null,
    proveedorCode: null,
    respuestaActual: null,
    convocatoria: null,
    setsFavor: null,
    setsContra: null,
    detalleSets: null,
    competicionEtiqueta: 'Federadas · cadete · femenino · 1ª DIVISIÓN · A',
    resultadoSincronizable: false,
    entrenadorId: 'ent-ana',
    entrenadorNombre: 'Ana Pérez',
    ...extra,
  }
}

const CADETE = partido()
const INFANTIL = partido({
  id: 'p2',
  equipoId: 'eq-infantil',
  equipoNombre: 'Infantil Verde',
  rival: 'Alcorcón',
  fechaHora: construirFechaHora(zona, '2031-10-06', '10:00'),
  jornada: '4',
  esLocal: false,
  lugar: 'Pabellón de Alcorcón',
  pabellonNombre: null,
  canchaNombre: null,
  competicionEtiqueta: 'Federadas · infantil · femenino · 2ª DIVISIÓN · B',
  entrenadorId: 'ent-luis',
  entrenadorNombre: 'Luis Gómez',
})
const ALEVIN_FINALIZADO = partido({
  id: 'p3',
  equipoId: 'eq-alevin',
  equipoNombre: 'Alevín Blanco',
  rival: 'Getafe',
  fechaHora: construirFechaHora(zona, '2031-10-10', '12:00'),
  estado: 'finalizado',
  esLocal: false,
  jornada: '3',
  setsFavor: 3,
  setsContra: 1,
  detalleSets: [
    { favor: 25, contra: 20 },
    { favor: 22, contra: 25 },
    { favor: 25, contra: 18 },
    { favor: 25, contra: 17 },
  ],
  competicionEtiqueta: null,
  entrenadorId: null,
  entrenadorNombre: null,
})

const EQUIPOS = [
  { id: 'eq-alevin', nombre: 'Alevín Blanco', tipoLiga: null },
  { id: 'eq-cadete', nombre: 'Cadete Negro', tipoLiga: null },
  { id: 'eq-infantil', nombre: 'Infantil Verde', tipoLiga: null },
]

const ENTRENADORES = [
  { id: 'ent-ana', nombre: 'Ana Pérez' },
  { id: 'ent-luis', nombre: 'Luis Gómez' },
]

function fila(equipoNombre: string, posicion: number, equipoId: string | null = null): FilaClasificacion {
  return { equipoNombre, equipoId, posicion, puntos: 9, partidosJugados: 3, partidosGanados: 3, partidosPerdidos: 0, clubIdExterno: null, proveedorCode: null }
}

const CLASIFICACIONES: ClasificacionDeEquipo[] = [
  { equipoId: 'eq-cadete', competicionId: 'c-cadete', competicionEtiqueta: 'Liga cadete', filas: [fila('Cadete Negro', 1, 'eq-cadete'), fila('Rival cadete', 2)] },
  { equipoId: 'eq-infantil', competicionId: 'c-infantil', competicionEtiqueta: 'Liga infantil', filas: [fila('Rival infantil', 1), fila('Infantil Verde', 2, 'eq-infantil')] },
]

/** Con los partidos jugados a la vista (feature #807: al entrar se ocultan), como antes de esa feature. */
const SIN_FILTROS = { equipo: 'todos', jornada: 'todos', sede: 'todos', entrenador: 'todos', jugados: 'mostrar' } as const

const MES_ACTUAL = resolverIntervaloPartidos('mes', undefined, fechaHoyEnZonaClub(zona).fechaISO) as Extract<IntervaloResuelto, { inicio: string }>

/** Props del intervalo por defecto (feature #758): el mes de hoy. */
const EN_MES_ACTUAL = {
  intervalo: 'mes' as const,
  navegacion: { rangoTexto: textoIntervaloPartidos(MES_ACTUAL), inicioAnterior: MES_ACTUAL.inicioAnterior, inicioSiguiente: MES_ACTUAL.inicioSiguiente },
}

function renderizar(props: Partial<Parameters<typeof PartidosExplorer>[0]> = {}) {
  return render(
    <PartidosExplorer
      modo="admin"
      actualizarResultado={actualizarResultadoPartidoAction}
      ruta="/admin/partidos"
      partidos={[CADETE, INFANTIL, ALEVIN_FINALIZADO]}
      equipos={EQUIPOS}
      entrenadores={ENTRENADORES}
      clasificaciones={CLASIFICACIONES}
      equiposClasificacion={EQUIPOS}
      intervalo="semana"
      navegacion={{ rangoTexto: '6 oct – 12 oct', inicioAnterior: '2031-09-29', inicioSiguiente: '2031-10-13' }}
      temporadaNombre="2031-2032"
      filtrosIniciales={SIN_FILTROS}
      {...props}
    />
  )
}

/** Equipo propio de cada fila, en el orden de la lista. */
function ordenLista(): string[] {
  return screen.getAllByRole('listitem').map((li) => EQUIPOS.find((e) => li.textContent?.includes(e.nombre))?.nombre ?? '?')
}

function filaDe(equipoNombre: string): HTMLElement {
  return screen.getAllByRole('listitem').find((li) => li.textContent?.includes(equipoNombre))!
}

function cambiarFiltro(etiqueta: string, valor: string) {
  const select = screen.getByText(etiqueta, { selector: 'span' }).parentElement!.querySelector('select')!
  fireEvent.change(select, { target: { value: valor } })
}

describe('PartidosExplorer', () => {
  it('lista disputados y pendientes juntos, por fecha ascendente', () => {
    renderizar()
    expect(ordenLista()).toEqual(['Infantil Verde', 'Cadete Negro', 'Alevín Blanco'])
  })

  it('un partido pendiente muestra competición, hora, lugar y estado, sin marcador', () => {
    renderizar()
    const cadete = filaDe('Cadete Negro')
    expect(within(cadete).getByText('· Federadas · cadete · femenino · 1ª DIVISIÓN · A', { exact: false })).toBeInTheDocument()
    expect(within(cadete).getAllByText('18:00').length).toBeGreaterThan(0)
    expect(within(cadete).getAllByText('Local · Príncipe de Asturias · Cancha 1').length).toBeGreaterThan(0)
    expect(within(cadete).getAllByText('Confirmado').length).toBeGreaterThan(0)
    expect(within(cadete).queryByText(/\d - \d/)).not.toBeInTheDocument()
  })

  it('los equipos van en orden local–visitante, y el marcador y los parciales se ven desde el local', () => {
    renderizar()
    const infantil = filaDe('Infantil Verde')
    expect(infantil.textContent!.indexOf('Alcorcón')).toBeLessThan(infantil.textContent!.indexOf('Infantil Verde', 10))

    // Alevín jugó fuera y ganó 3-1: el local (Getafe) va primero con 1 set.
    const alevin = filaDe('Alevín Blanco')
    expect(within(alevin).getByText('1 - 3')).toHaveClass('text-club')
    expect(within(alevin).getAllByText('20-25 / 25-22 / 18-25 / 17-25').length).toBeGreaterThan(0)
    expect(within(alevin).getAllByText('Finalizado').length).toBeGreaterThan(0)
  })

  it('un partido que la federación aún no ha programado muestra la fecha de su jornada y "Fecha y hora por confirmar" (features #689 y #743)', () => {
    const sinProgramar = partido({ id: 'p4', rival: 'Móstoles', fechaHora: construirFechaHora(zona, '2031-10-12', '00:00'), fechaPorConfirmar: true, estado: 'pendiente_programacion' })
    renderizar({ partidos: [sinProgramar] })

    expect(screen.getAllByText('Fecha y hora por confirmar').length).toBeGreaterThan(0)
    expect(screen.queryByText('00:00')).not.toBeInTheDocument()
    const caja = screen.getByText('12').parentElement!
    expect(caja).toHaveTextContent('DOM12OCT')
    expect(screen.queryByText('—')).not.toBeInTheDocument()
  })

  it('filtra por equipo, jornada y sede, y guarda los filtros en la URL', () => {
    renderizar(EN_MES_ACTUAL)

    cambiarFiltro('Equipo', 'eq-cadete')
    expect(ordenLista()).toEqual(['Cadete Negro'])
    expect(window.location.search).toBe('?equipo=eq-cadete&jugados=mostrar')

    cambiarFiltro('Equipo', 'todos')
    cambiarFiltro('Jornada', '3')
    expect(ordenLista()).toEqual(['Cadete Negro', 'Alevín Blanco'])

    cambiarFiltro('Jornada', 'todos')
    cambiarFiltro('Sede', 'visitante')
    expect(ordenLista()).toEqual(['Infantil Verde', 'Alevín Blanco'])
    expect(window.location.search).toBe('?sede=visitante&jugados=mostrar')
  })

  it('Admin filtra por entrenador responsable o "Sin asignar" (feature #636)', () => {
    renderizar(EN_MES_ACTUAL)

    cambiarFiltro('Entrenador', 'ent-ana')
    expect(ordenLista()).toEqual(['Cadete Negro'])
    expect(window.location.search).toBe('?entrenador=ent-ana&jugados=mostrar')

    cambiarFiltro('Entrenador', 'sin-asignar')
    expect(ordenLista()).toEqual(['Alevín Blanco'])
  })

  it('el entrenador no tiene filtro de entrenador y navega por su propia ruta', () => {
    renderizar({ modo: 'entrenador', ruta: '/entrenador/partido', entrenadores: [], filtrosIniciales: { ...SIN_FILTROS, equipo: 'eq-cadete' } })

    expect(screen.queryByText('Entrenador', { selector: 'span' })).not.toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Semana siguiente' })[0])
    expect(push).toHaveBeenLastCalledWith('/entrenador/partido?intervalo=semana&inicio=2031-10-13&equipo=eq-cadete&jugados=mostrar')
  })

  it('cambiar de semana o de intervalo conserva los filtros', () => {
    renderizar({ filtrosIniciales: { ...SIN_FILTROS, equipo: 'eq-cadete' } })

    fireEvent.click(screen.getAllByRole('button', { name: 'Semana siguiente' })[0])
    expect(push).toHaveBeenLastCalledWith('/admin/partidos?intervalo=semana&inicio=2031-10-13&equipo=eq-cadete&jugados=mostrar')

    // Mes es el periodo por defecto (feature #758): no se escribe en la URL.
    fireEvent.change(screen.getAllByRole('combobox', { name: 'Periodo' })[0], { target: { value: 'mes' } })
    expect(push).toHaveBeenLastCalledWith('/admin/partidos?equipo=eq-cadete&jugados=mostrar')
  })

  it('Periodo es un desplegable y la semana un campo con rótulo y "Hoy", como el resto de filtros (feature #704)', () => {
    renderizar()

    expect(screen.getAllByRole('combobox', { name: 'Periodo' })[0]).toHaveValue('semana')
    expect(screen.queryByRole('button', { name: 'Mes' })).not.toBeInTheDocument()
    expect(screen.getAllByText('6 oct – 12 oct')[0]).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Hoy' })[0]).toHaveAttribute('href', '/admin/partidos?intervalo=semana&jugados=mostrar')
  })

  it('temporada: sin selector de semana, con el nombre de la temporada', () => {
    renderizar({ intervalo: 'temporada', navegacion: null })

    expect(screen.queryByRole('button', { name: 'Semana siguiente' })).not.toBeInTheDocument()
    expect(screen.getAllByText('Temporada 2031-2032', { exact: false })[0]).toBeInTheDocument()
  })

  it('estados vacíos: sin temporada activa, sin partidos y sin coincidencias', () => {
    const { unmount } = renderizar({ intervalo: 'temporada', navegacion: null, temporadaNombre: null, partidos: [] })
    expect(screen.getByText('Sin temporada activa')).toBeInTheDocument()
    unmount()

    renderizar({ partidos: [] })
    expect(screen.getByText('No hay partidos en este intervalo.')).toBeInTheDocument()
  })

  describe('demasiados filtros (feature #758)', () => {
    it('si los filtros ocultan todos los partidos del intervalo, lo dice y "Quitar filtros" los quita sin cambiar de intervalo', () => {
      renderizar({ filtrosIniciales: { ...SIN_FILTROS, equipo: 'eq-cadete', sede: 'visitante' } })
      expect(screen.getByText('Demasiados filtros')).toBeInTheDocument()
      expect(screen.getByText('No hay partidos con estos filtros.')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }))
      expect(ordenLista()).toEqual(['Infantil Verde', 'Cadete Negro', 'Alevín Blanco'])
      expect(window.location.search).toBe('?intervalo=semana&jugados=mostrar')
      expect(push).not.toHaveBeenCalled()
    })

    it('fuera de Admin (sin filtro "Entrenador") también vuelve a mostrarlo todo', () => {
      renderizar({ modo: 'publico', actualizarResultado: undefined, ruta: '/cv-collado-villalba/', entrenadores: [], filtrosIniciales: { ...SIN_FILTROS, jornada: '9' } })
      fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }))
      expect(ordenLista()).toEqual(['Infantil Verde', 'Cadete Negro', 'Alevín Blanco'])
    })

    it('sin partidos en el intervalo no culpa a los filtros', () => {
      renderizar({ partidos: [], filtrosIniciales: { ...SIN_FILTROS, equipo: 'eq-cadete' } })
      expect(screen.getByText('No hay partidos en este intervalo.')).toBeInTheDocument()
      expect(screen.queryByText('Demasiados filtros')).not.toBeInTheDocument()
    })
  })

  it('muestra 30 filas y "Mostrar más" añade el resto', () => {
    const muchos = Array.from({ length: 35 }, (_, i) => partido({ id: `m${i}`, fechaHora: construirFechaHora(zona, '2031-10-08', `${String(8 + Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`) }))
    const { container } = renderizar({ partidos: muchos })

    // `querySelectorAll` y `getByText`, no `getAllByRole`: calcular los roles
    // de 35 filas tardaba ~2,5 s y, con la suite completa en paralelo,
    // superaba el límite de 10 s.
    expect(container.querySelectorAll('li')).toHaveLength(30)
    fireEvent.click(screen.getByText('Mostrar más (5)'))
    expect(container.querySelectorAll('li')).toHaveLength(35)
  })

  describe('al entrar en un partido', () => {
    it('Admin: uno pendiente abre el detalle de Deportista sin "¿Asistirás?"', () => {
      renderizar({ partidos: [CADETE] })
      fireEvent.click(within(filaDe('Cadete Negro')).getAllByRole('button')[0])
      expect(screen.getByText('Información del partido')).toBeInTheDocument()
      expect(screen.getByText('Ver en Google Maps')).toBeInTheDocument()
      expect(screen.queryByText('¿Asistirás?')).not.toBeInTheDocument()
    })

    it('uno disputado abre el detalle con el resultado, también al entrenador', () => {
      renderizar({ modo: 'entrenador', ruta: '/entrenador/partido', partidos: [ALEVIN_FINALIZADO] })
      fireEvent.click(within(filaDe('Alevín Blanco')).getAllByRole('button')[0])
      expect(screen.getByText('Información del partido')).toBeInTheDocument()
      expect(screen.queryByText('Ver en Google Maps')).not.toBeInTheDocument()
      expect(push).not.toHaveBeenCalled()
    })

    it('los detalles, disputado o pendiente, se cierran con la "X" de la esquina (feature #741)', () => {
      renderizar({ partidos: [ALEVIN_FINALIZADO, CADETE] })
      for (const equipo of ['Alevín Blanco', 'Cadete Negro']) {
        fireEvent.click(within(filaDe(equipo)).getAllByRole('button')[0])
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar' }))
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      }
    })

    it('Entrenador: uno pendiente abre su pantalla de partido (balones, reasignar, aplazar, incidencia)', () => {
      renderizar({ modo: 'entrenador', ruta: '/entrenador/partido', partidos: [CADETE] })
      fireEvent.click(within(filaDe('Cadete Negro')).getAllByRole('button')[0])
      expect(push).toHaveBeenCalledWith('/entrenador/partido/p1')
    })
  })

  describe('clasificación de la columna derecha', () => {
    it('con Equipo en Todos y varios equipos, un selector elige cuál (de una en una)', () => {
      renderizar()
      const selector = screen.getByRole('combobox', { name: 'Equipo de la clasificación' })
      expect(screen.getByText('Liga cadete', { exact: false })).toBeInTheDocument()
      expect(screen.queryByText('Liga infantil', { exact: false })).not.toBeInTheDocument()

      fireEvent.change(selector, { target: { value: 'eq-infantil' } })
      expect(screen.getByText('Liga infantil', { exact: false })).toBeInTheDocument()
      expect(screen.queryByText('Liga cadete', { exact: false })).not.toBeInTheDocument()
    })

    it('con un equipo filtrado, muestra directamente su clasificación sin selector', () => {
      renderizar()
      cambiarFiltro('Equipo', 'eq-infantil')

      expect(screen.queryByRole('combobox', { name: 'Equipo de la clasificación' })).not.toBeInTheDocument()
      expect(screen.getByText('Liga infantil', { exact: false })).toBeInTheDocument()
    })

    it('con un único equipo con clasificación, sin selector', () => {
      renderizar({ clasificaciones: [CLASIFICACIONES[0]] })
      expect(screen.queryByRole('combobox', { name: 'Equipo de la clasificación' })).not.toBeInTheDocument()
      expect(screen.getByText('Liga cadete', { exact: false })).toBeInTheDocument()
    })

    it('"Ver clasificación completa" solo si se indica (Admin)', () => {
      const { unmount } = renderizar({ hrefClasificacionCompleta: '/admin/partidos/clasificacion' })
      expect(screen.getByRole('link', { name: /Ver clasificación completa/ })).toHaveAttribute('href', '/admin/partidos/clasificacion')
      unmount()

      renderizar({ modo: 'entrenador', ruta: '/entrenador/partido' })
      expect(screen.queryByRole('link', { name: /Ver clasificación completa/ })).not.toBeInTheDocument()
    })
  })

  describe('filtros en móvil (feature #741)', () => {
    function abrirPanel(): HTMLElement {
      fireEvent.click(screen.getByRole('button', { name: /^Filtros \(\d+\)$/ }))
      return screen.getByRole('dialog', { name: 'Filtros' })
    }

    function cambiarEnPanel(panel: HTMLElement, etiqueta: string, valor: string) {
      fireEvent.change(within(panel).getByRole('combobox', { name: etiqueta }), { target: { value: valor } })
    }

    it('la barra plegada cuenta los filtros activos y abre el panel con los mismos campos', () => {
      renderizar({ filtrosIniciales: { ...SIN_FILTROS, equipo: 'eq-cadete', sede: 'local' } })

      expect(screen.getByRole('button', { name: 'Filtros (2)' })).toBeInTheDocument()
      const panel = abrirPanel()
      // Feature #810: el periodo y su navegación van fuera del panel.
      expect(within(panel).queryByRole('combobox', { name: 'Periodo' })).not.toBeInTheDocument()
      expect(within(panel).queryByText('6 oct – 12 oct')).not.toBeInTheDocument()
      expect(within(panel).queryByRole('button', { name: 'Semana siguiente' })).not.toBeInTheDocument()
      expect(within(panel).getByRole('combobox', { name: 'Equipo' })).toHaveValue('eq-cadete')
      expect(within(panel).getByRole('combobox', { name: 'Jornada' })).toHaveValue('todos')
      expect(within(panel).getByRole('combobox', { name: 'Sede' })).toHaveValue('local')
      expect(within(panel).getByRole('combobox', { name: 'Entrenador' })).toBeInTheDocument()
    })

    it('Entrenador y web pública, sin filtro "Entrenador"', () => {
      renderizar({ modo: 'entrenador', ruta: '/entrenador/partido', entrenadores: [] })
      expect(within(abrirPanel()).queryByRole('combobox', { name: 'Entrenador' })).not.toBeInTheDocument()
    })

    it('los cambios no se aplican hasta "Aplicar", que filtra sin recargar y guarda la URL', () => {
      renderizar(EN_MES_ACTUAL)
      const panel = abrirPanel()

      cambiarEnPanel(panel, 'Equipo', 'eq-cadete')
      cambiarEnPanel(panel, 'Jornada', '3')
      expect(ordenLista()).toEqual(['Infantil Verde', 'Cadete Negro', 'Alevín Blanco'])

      fireEvent.click(within(panel).getByRole('button', { name: 'Aplicar' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(ordenLista()).toEqual(['Cadete Negro'])
      expect(window.location.search).toBe('?equipo=eq-cadete&jornada=3&jugados=mostrar')
      expect(push).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'Filtros (2)' })).toBeInTheDocument()
    })

    it('cerrar descarta los cambios pendientes', () => {
      renderizar()
      let panel = abrirPanel()
      cambiarEnPanel(panel, 'Sede', 'visitante')
      fireEvent.click(within(panel).getByRole('button', { name: 'Cerrar' }))

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(ordenLista()).toEqual(['Infantil Verde', 'Cadete Negro', 'Alevín Blanco'])
      panel = abrirPanel()
      expect(within(panel).getByRole('combobox', { name: 'Sede' })).toHaveValue('todos')
    })

    describe('periodo fuera del panel (feature #810)', () => {
      /** Control de la versión móvil: el segundo en el DOM (el primero es la `FilterBar` de escritorio). */
      function movil<T>(elementos: T[]): T {
        expect(elementos).toHaveLength(2)
        return elementos[1]
      }

      it('el selector de periodo cambia de periodo al momento (el actual), con los filtros, y no cuenta como filtro', () => {
        renderizar({ filtrosIniciales: { ...SIN_FILTROS, equipo: 'eq-cadete' } })
        expect(screen.getByRole('button', { name: 'Filtros (1)' })).toBeInTheDocument()
        const periodo = movil(screen.getAllByRole('combobox', { name: 'Periodo' }))
        expect(periodo).toHaveValue('semana')

        fireEvent.change(periodo, { target: { value: 'temporada' } })
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        expect(push).toHaveBeenLastCalledWith('/admin/partidos?intervalo=temporada&equipo=eq-cadete&jugados=mostrar')
      })

      it('las flechas y «Hoy» de la semana navegan al momento, sin abrir el panel, con los filtros', () => {
        renderizar({ filtrosIniciales: { ...SIN_FILTROS, equipo: 'eq-cadete' } })
        expect(movil(screen.getAllByText('6 oct – 12 oct'))).toBeInTheDocument()

        fireEvent.click(movil(screen.getAllByRole('button', { name: 'Semana siguiente' })))
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        expect(push).toHaveBeenLastCalledWith('/admin/partidos?intervalo=semana&inicio=2031-10-13&equipo=eq-cadete&jugados=mostrar')
        fireEvent.click(movil(screen.getAllByRole('button', { name: 'Semana anterior' })))
        expect(push).toHaveBeenLastCalledWith('/admin/partidos?intervalo=semana&inicio=2031-09-29&equipo=eq-cadete&jugados=mostrar')
        expect(movil(screen.getAllByRole('link', { name: 'Hoy' }))).toHaveAttribute('href', '/admin/partidos?intervalo=semana&equipo=eq-cadete&jugados=mostrar')
      })

      it('con Temporada, el nombre de la temporada sin flechas', () => {
        renderizar({ intervalo: 'temporada', navegacion: null })
        expect(movil(screen.getAllByText('Temporada 2031-2032'))).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Semana siguiente' })).not.toBeInTheDocument()
      })
    })

    it('"Limpiar filtros" deja todo en "Todos" al aplicar, sin cambiar el periodo (feature #810)', () => {
      renderizar({ filtrosIniciales: { ...SIN_FILTROS, equipo: 'eq-cadete', entrenador: 'ent-ana' } })
      const panel = abrirPanel()

      fireEvent.click(within(panel).getByRole('button', { name: 'Limpiar filtros' }))
      expect(within(panel).getByRole('combobox', { name: 'Equipo' })).toHaveValue('todos')
      expect(within(panel).getByRole('combobox', { name: 'Entrenador' })).toHaveValue('todos')
      fireEvent.click(within(panel).getByRole('button', { name: 'Aplicar' }))

      expect(push).not.toHaveBeenCalled()
      expect(window.location.search).toBe('?intervalo=semana&jugados=mostrar')
      expect(screen.getByRole('button', { name: 'Filtros (0)' })).toBeInTheDocument()
    })

    it('"Limpiar filtros" en el mes actual, fuera de Admin, solo filtra y vuelve a mostrarlo todo', () => {
      renderizar({ ...EN_MES_ACTUAL, modo: 'entrenador', ruta: '/entrenador/partido', entrenadores: [], filtrosIniciales: { ...SIN_FILTROS, equipo: 'eq-cadete' } })
      expect(ordenLista()).toEqual(['Cadete Negro'])
      const panel = abrirPanel()

      fireEvent.click(within(panel).getByRole('button', { name: 'Limpiar filtros' }))
      fireEvent.click(within(panel).getByRole('button', { name: 'Aplicar' }))

      expect(push).not.toHaveBeenCalled()
      expect(ordenLista()).toEqual(['Infantil Verde', 'Cadete Negro', 'Alevín Blanco'])
    })

    it('sin temporada activa, solo el selector de periodo (sin barra de filtros)', () => {
      renderizar({ intervalo: 'temporada', navegacion: null, temporadaNombre: null, partidos: [] })
      expect(screen.queryByRole('button', { name: /^Filtros/ })).not.toBeInTheDocument()
      expect(screen.getAllByRole('combobox', { name: 'Periodo' })[1]).toHaveValue('temporada')
    })
  })

  describe('web pública (feature #728, modo "publico")', () => {
    const EN_JUEGO = partido({ id: 'en-juego', fechaHora: construirFechaHoraDeHoy(zona, '00:00'), resultadoSincronizable: true })

    function renderizarPublico(props: Partial<Parameters<typeof PartidosExplorer>[0]> = {}) {
      return renderizar({ modo: 'publico', actualizarResultado: undefined, ruta: '/cv-collado-villalba/', entrenadores: [], ...props })
    }

    it('sin filtro "Entrenador" ni "Actualizar resultado", y navega por su propia ruta', () => {
      renderizarPublico({ partidos: [EN_JUEGO, CADETE] })

      expect(screen.queryByText('Entrenador', { selector: 'span' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Actualizar resultado' })).not.toBeInTheDocument()
      fireEvent.click(screen.getAllByRole('button', { name: 'Semana siguiente' })[0])
      expect(push).toHaveBeenLastCalledWith('/cv-collado-villalba/?intervalo=semana&inicio=2031-10-13&jugados=mostrar')
    })

    it('un partido pendiente abre su detalle de solo lectura, no la pantalla del entrenador', () => {
      renderizarPublico({ partidos: [CADETE] })
      fireEvent.click(within(filaDe('Cadete Negro')).getAllByRole('button')[0])

      expect(screen.getByText('Información del partido')).toBeInTheDocument()
      expect(screen.queryByText('¿Asistirás?')).not.toBeInTheDocument()
      expect(push).not.toHaveBeenCalled()
    })

    it('uno disputado abre el detalle con el resultado', () => {
      renderizarPublico({ partidos: [ALEVIN_FINALIZADO] })
      fireEvent.click(within(filaDe('Alevín Blanco')).getAllByRole('button')[0])

      expect(screen.getByText('Información del partido')).toBeInTheDocument()
    })
  })

  describe('Actualizar resultado (Admin, mismo criterio que "Hoy en el club", issue #620)', () => {
    const EN_JUEGO = partido({ id: 'en-juego', fechaHora: construirFechaHoraDeHoy(zona, '00:00'), resultadoSincronizable: true })

    it('solo en un partido ya empezado, no finalizado y sincronizable, y nunca al entrenador', () => {
      const { unmount } = renderizar({ partidos: [EN_JUEGO, CADETE, partido({ id: 'no-sinc', fechaHora: construirFechaHoraDeHoy(zona, '00:00') })] })
      expect(screen.getAllByRole('button', { name: 'Actualizar resultado' })).toHaveLength(1)
      unmount()

      renderizar({ modo: 'entrenador', ruta: '/entrenador/partido', partidos: [EN_JUEGO] })
      expect(screen.queryByRole('button', { name: 'Actualizar resultado' })).not.toBeInTheDocument()
    })

    it('va a la izquierda del estado, y el estado y la flecha también abren el partido', () => {
      renderizar({ partidos: [EN_JUEGO] })
      const fila = filaDe('Cadete Negro')
      const actualizar = within(fila).getByRole('button', { name: 'Actualizar resultado' })
      const estado = within(fila).getAllByText('Confirmado').find((el) => !el.classList.contains('sr-only'))!
      expect(actualizar.compareDocumentPosition(estado) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

      fireEvent.click(estado)
      expect(screen.getByText('Información del partido')).toBeInTheDocument()
    })

    it('al pulsarlo actualiza ese partido; si falla, muestra el error', async () => {
      vi.mocked(actualizarResultadoPartidoAction).mockResolvedValueOnce({ ok: true })
      renderizar({ partidos: [EN_JUEGO] })

      fireEvent.click(screen.getByRole('button', { name: 'Actualizar resultado' }))
      await waitFor(() => expect(actualizarResultadoPartidoAction).toHaveBeenCalledWith('en-juego'))

      vi.mocked(actualizarResultadoPartidoAction).mockResolvedValueOnce({ ok: false, error: 'Espera unos minutos' })
      fireEvent.click(screen.getByRole('button', { name: 'Actualizar resultado' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Espera unos minutos')
    })

    // Feature #1022: forzar el resultado oficial descarta el manual, así que se confirma.
    it('en un partido con resultado manual pide confirmación antes de actualizar', async () => {
      vi.mocked(actualizarResultadoPartidoAction).mockClear()
      vi.mocked(actualizarResultadoPartidoAction).mockResolvedValueOnce({ ok: true })
      const MANUAL = { ...EN_JUEGO, estado: 'finalizado', resultadoManual: true, setsFavor: 3, setsContra: 0 }
      renderizar({ partidos: [MANUAL] })

      fireEvent.click(screen.getByRole('button', { name: 'Actualizar resultado' }))
      expect(await screen.findByText(/resultado puesto a mano/)).toBeInTheDocument()
      expect(actualizarResultadoPartidoAction).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
      expect(actualizarResultadoPartidoAction).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: 'Actualizar resultado' }))
      fireEvent.click(await screen.findByRole('button', { name: 'Actualizar' }))
      await waitFor(() => expect(actualizarResultadoPartidoAction).toHaveBeenCalledWith('en-juego'))
    })

    // Feature #751: si faltan los datos del club del organizador, enlaza a la temporada.
    it('si faltan los datos del organizador, el error enlaza a la temporada', async () => {
      vi.mocked(actualizarResultadoPartidoAction).mockResolvedValueOnce({
        ok: false,
        error: 'Configura «Id del club en FMVB» para la temporada 2026/2027 en Temporadas › Organizadores.',
        enlace: '/admin/temporadas/t1',
      })
      renderizar({ partidos: [EN_JUEGO] })

      fireEvent.click(screen.getByRole('button', { name: 'Actualizar resultado' }))

      const alerta = await screen.findByRole('alert')
      expect(alerta).toHaveTextContent('Configura «Id del club en FMVB»')
      expect(within(alerta).getByRole('link', { name: 'Ir a la temporada' })).toHaveAttribute('href', '/admin/temporadas/t1')
    })
  })

  describe('Gestionar partido (feature #755)', () => {
    const EDICION = { entrenadorAsignadoId: 'ent-ana', ocupacion: { pabellonId: 'pab-1', canchaIds: null }, competicionLibre: 'Liga local', setsPorPartido: 5 }
    const CADETE_EDITABLE = partido({ edicion: EDICION })
    const FINALIZADO_EDITABLE = { ...ALEVIN_FINALIZADO, edicion: { ...EDICION, ocupacion: null } }
    const GESTION = {
      acciones: {
        crear: vi.fn(),
        actualizar: vi.fn(),
        cambiarEstado: vi.fn(),
        comprobarConflicto: vi.fn(),
        guardarResultado: vi.fn(),
        quitarResultado: vi.fn(),
      },
      opciones: {
        equipos: [
          { id: 'eq-cadete', nombre: 'Cadete Negro', entrenadorPrincipalId: 'ent-ana' },
          { id: 'eq-alevin', nombre: 'Alevín Blanco', entrenadorPrincipalId: null },
        ],
        entrenadores: ENTRENADORES,
        pabellones: [{ id: 'pab-1', nombre: 'Príncipe de Asturias', canchas: [{ id: 'cancha-1', nombre: 'Cancha 1' }] }],
      },
    }

    function abrirDetalle(equipoNombre: string) {
      fireEvent.click(within(filaDe(equipoNombre)).getAllByRole('button')[0])
    }

    it('Admin: el detalle de un partido pendiente abre "Gestionar partido" con sus datos', () => {
      renderizar({ partidos: [CADETE_EDITABLE], gestion: GESTION })
      abrirDetalle('Cadete Negro')
      fireEvent.click(screen.getByRole('button', { name: 'Gestionar partido' }))

      const modal = screen.getByRole('dialog')
      expect(within(modal).getByLabelText('Rival')).toHaveValue('Leganés')
      expect(within(modal).getByLabelText('Competición')).toHaveValue('Liga local')
      expect(within(modal).getByLabelText('Entrenador')).toHaveValue('ent-ana')
      expect(within(modal).getByLabelText('Pabellón')).toHaveValue('pab-1')
      // El detalle se cierra al abrir la gestión: un solo modal.
      expect(screen.queryByText('Información del partido')).not.toBeInTheDocument()
    })

    it('Admin: también desde el detalle de un partido disputado', () => {
      renderizar({ partidos: [FINALIZADO_EDITABLE], gestion: GESTION })
      abrirDetalle('Alevín Blanco')
      expect(screen.getByRole('button', { name: 'Gestionar partido' })).toBeInTheDocument()
    })

    it('tras guardar, cierra el modal con lo guardado', async () => {
      GESTION.acciones.actualizar.mockResolvedValue({ ok: true })
      GESTION.acciones.comprobarConflicto.mockResolvedValue({ ok: true, conflictos: [] })
      renderizar({ partidos: [CADETE_EDITABLE], gestion: GESTION })
      abrirDetalle('Cadete Negro')
      fireEvent.click(screen.getByRole('button', { name: 'Gestionar partido' }))
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar' }))

      await waitFor(() => expect(GESTION.acciones.actualizar).toHaveBeenCalledWith('p1', expect.objectContaining({ rival: 'Leganés', competicion: 'Liga local', entrenadorId: 'ent-ana' })))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('no se ofrece en un partido de un equipo fuera de la temporada activa o abierta', () => {
      renderizar({ partidos: [partido({ equipoId: 'eq-otra-temporada', edicion: EDICION })], gestion: GESTION })
      abrirDetalle('Cadete Negro')
      expect(screen.getByText('Información del partido')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Gestionar partido' })).not.toBeInTheDocument()
    })

    it('ni Entrenador ni la web pública lo tienen', () => {
      const { unmount } = renderizar({ modo: 'entrenador', ruta: '/entrenador/partido', partidos: [FINALIZADO_EDITABLE], gestion: GESTION })
      abrirDetalle('Alevín Blanco')
      expect(screen.queryByRole('button', { name: 'Gestionar partido' })).not.toBeInTheDocument()
      unmount()

      renderizar({ modo: 'publico', ruta: '/cv-collado-villalba/', partidos: [CADETE_EDITABLE], gestion: GESTION })
      abrirDetalle('Cadete Negro')
      expect(screen.queryByRole('button', { name: 'Gestionar partido' })).not.toBeInTheDocument()
    })
  })

  describe('información adicional del partido (feature #799)', () => {
    const JUGADO = partido({
      id: 'jugado',
      fechaHora: construirFechaHora(zona, '2026-10-03', '18:00'),
      estado: 'finalizado',
      origen: 'sincronizado',
      competicionId: 'c-cadete',
      setsFavor: 3,
      setsContra: 1,
      resultadoManual: true,
      posicionPropia: 3,
      posicionRival: 5,
    })

    it('posición de cada equipo junto a su escudo, alineada en todas las filas', () => {
      renderizar({ partidos: [JUGADO, INFANTIL] })
      expect(within(filaDe('Cadete Negro')).getByText('3º')).toBeInTheDocument()
      expect(within(filaDe('Cadete Negro')).getByText('5º')).toBeInTheDocument()
      // La fila sin posición reserva la casilla vacía.
      expect(within(filaDe('Infantil Verde')).getAllByTitle('Posición en la clasificación al comenzar el partido')).toHaveLength(2)
    })

    it('sin ninguna posición en la lista, no hay casilla', () => {
      renderizar({ partidos: [INFANTIL] })
      expect(screen.queryByTitle('Posición en la clasificación al comenzar el partido')).not.toBeInTheDocument()
    })

    it('«Resultado manual» en la fila y en el detalle', () => {
      renderizar({ partidos: [JUGADO] })
      // Bajo los equipos en móvil y en la columna de la derecha en escritorio.
      expect(within(filaDe('Cadete Negro')).getAllByText('Resultado manual')).toHaveLength(2)
      fireEvent.click(within(filaDe('Cadete Negro')).getAllByRole('button')[0])
      expect(within(screen.getByRole('dialog')).getByText('Resultado manual')).toBeInTheDocument()
      expect(within(screen.getByRole('dialog')).getByText('3º en la tabla')).toBeInTheDocument()
    })

    it('Admin: «Actualizar resultado» también en un partido con resultado manual', () => {
      renderizar({ partidos: [{ ...JUGADO, resultadoSincronizable: true }] })
      expect(within(filaDe('Cadete Negro')).getByRole('button', { name: 'Actualizar resultado' })).toBeInTheDocument()
    })

    describe('bloque «Resultado» de «Gestionar partido»', () => {
      const EDICION = { entrenadorAsignadoId: 'ent-ana', ocupacion: { pabellonId: 'pab-1', canchaIds: null }, competicionLibre: null, setsPorPartido: 5 }
      const guardarResultado = vi.fn()
      const quitarResultado = vi.fn()
      const GESTION = {
        acciones: { crear: vi.fn(), actualizar: vi.fn(), cambiarEstado: vi.fn(), comprobarConflicto: vi.fn(), guardarResultado, quitarResultado },
        opciones: {
          equipos: [{ id: 'eq-cadete', nombre: 'Cadete Negro', entrenadorPrincipalId: 'ent-ana' }],
          entrenadores: ENTRENADORES,
          pabellones: [{ id: 'pab-1', nombre: 'Príncipe de Asturias', canchas: [{ id: 'cancha-1', nombre: 'Cancha 1' }] }],
        },
      }

      function abrirGestion(p: PartidoAdmin) {
        renderizar({ partidos: [p], gestion: GESTION })
        fireEvent.click(within(filaDe('Cadete Negro')).getAllByRole('button')[0])
        fireEvent.click(screen.getByRole('button', { name: 'Gestionar partido' }))
        return screen.getByRole('dialog')
      }

      beforeEach(() => {
        guardarResultado.mockReset()
        quitarResultado.mockReset()
      })

      it('no aparece en un partido que aún no ha empezado', () => {
        const modal = abrirGestion(partido({ edicion: EDICION }))
        expect(within(modal).queryByRole('group', { name: 'Resultado del partido' })).not.toBeInTheDocument()
      })

      it('valida los sets con los de la competición antes de guardar', () => {
        const modal = abrirGestion(partido({ fechaHora: construirFechaHora(zona, '2026-10-03', '18:00'), edicion: EDICION }))
        fireEvent.change(within(modal).getByLabelText('Sets de Cadete Negro'), { target: { value: '2' } })
        fireEvent.change(within(modal).getByLabelText('Sets de Leganés'), { target: { value: '1' } })
        fireEvent.click(within(modal).getByRole('button', { name: 'Guardar resultado' }))
        expect(within(modal).getByText('En esta competición gana quien llega a 3 sets.')).toBeInTheDocument()
        expect(guardarResultado).not.toHaveBeenCalled()
      })

      it('guarda sets y parciales y recarga', async () => {
        guardarResultado.mockResolvedValue({ ok: true })
        const modal = abrirGestion(partido({ fechaHora: construirFechaHora(zona, '2026-10-03', '18:00'), edicion: EDICION }))
        fireEvent.change(within(modal).getByLabelText('Sets de Cadete Negro'), { target: { value: '3' } })
        fireEvent.change(within(modal).getByLabelText('Sets de Leganés'), { target: { value: '0' } })
        for (const set of [1, 2, 3]) {
          fireEvent.change(within(modal).getByLabelText(`Puntos de Cadete Negro en el set ${set}`), { target: { value: '25' } })
          fireEvent.change(within(modal).getByLabelText(`Puntos de Leganés en el set ${set}`), { target: { value: String(15 + set) } })
        }
        fireEvent.click(within(modal).getByRole('button', { name: 'Guardar resultado' }))

        expect(guardarResultado).toHaveBeenCalledWith('p1', {
          setsFavor: 3,
          setsContra: 0,
          parciales: [
            { favor: 25, contra: 16 },
            { favor: 25, contra: 17 },
            { favor: 25, contra: 18 },
          ],
        })
      })

      it('«Quitar resultado» solo si ya tiene uno', async () => {
        quitarResultado.mockResolvedValue({ ok: true })
        const modal = abrirGestion({ ...JUGADO, id: 'p1', edicion: EDICION })
        expect(within(modal).getByLabelText('Sets de Cadete Negro')).toHaveValue(3)
        fireEvent.click(within(modal).getByRole('button', { name: 'Quitar resultado' }))
        await waitFor(() => expect(quitarResultado).toHaveBeenCalledWith('p1'))
      })
    })
  })

  describe('feature #807', () => {
    /** Como al entrar: sin `jugados` en la URL. */
    const AL_ENTRAR = { equipo: 'todos', jornada: 'todos', sede: 'todos', entrenador: 'todos' }
    const EN_JORNADA = { intervalo: 'jornada' as const, navegacion: null }

    beforeEach(() => {
      document.cookie = 'partidos_intervalo=; path=/; max-age=0'
    })

    function casilla() {
      return screen.getByRole('checkbox', { name: 'Ocultar partidos jugados' })
    }

    describe('«Ocultar partidos jugados»', () => {
      it('al entrar está marcada y oculta los finalizados; desmarcada los muestra y lo guarda en la URL', () => {
        renderizar({ filtrosIniciales: AL_ENTRAR })
        expect(casilla()).toBeChecked()
        expect(ordenLista()).toEqual(['Infantil Verde', 'Cadete Negro'])
        expect(screen.getAllByText('2 resultados')).toHaveLength(2) // escritorio y móvil

        fireEvent.click(casilla())
        expect(ordenLista()).toEqual(['Infantil Verde', 'Cadete Negro', 'Alevín Blanco'])
        expect(window.location.search).toBe('?intervalo=semana&jugados=mostrar')

        fireEvent.click(casilla())
        expect(ordenLista()).toEqual(['Infantil Verde', 'Cadete Negro'])
        expect(window.location.search).toBe('?intervalo=semana')
      })

      it('desmarcada, se conserva al cambiar de semana', () => {
        renderizar({ filtrosIniciales: AL_ENTRAR })
        fireEvent.click(casilla())
        fireEvent.click(screen.getAllByRole('button', { name: 'Semana siguiente' })[0])
        expect(push).toHaveBeenLastCalledWith('/admin/partidos?intervalo=semana&inicio=2031-10-13&jugados=mostrar')
      })

      it('si solo quedan partidos jugados, lo dice y «Mostrar jugados» los enseña', () => {
        renderizar({ filtrosIniciales: AL_ENTRAR, partidos: [ALEVIN_FINALIZADO] })
        expect(screen.getByText('Sin partidos pendientes')).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Mostrar jugados' }))
        expect(ordenLista()).toEqual(['Alevín Blanco'])
        expect(casilla()).not.toBeChecked()
      })
    })

    it('cada fila muestra su jornada', () => {
      renderizar()
      expect(within(filaDe('Cadete Negro')).getByText('Jornada 3')).toBeInTheDocument()
      expect(within(filaDe('Infantil Verde')).getByText('Jornada 4')).toBeInTheDocument()
    })

    describe('periodo Jornada', () => {
      it('el desplegable va en el orden Jornada · Semana · Mes · Temporada', () => {
        renderizar()
        const opciones = within(screen.getAllByRole('combobox', { name: 'Periodo' })[0]).getAllByRole('option')
        expect(opciones.map((o) => o.textContent)).toEqual(['Jornada', 'Semana', 'Mes', 'Temporada'])
      })

      it('elegirlo carga la temporada y lo recuerda en el navegador; la jornada del filtro es la que se verá', () => {
        renderizar({ filtrosIniciales: { ...AL_ENTRAR, jornada: '3' } })
        fireEvent.change(screen.getAllByRole('combobox', { name: 'Periodo' })[0], { target: { value: 'jornada' } })
        expect(push).toHaveBeenLastCalledWith('/admin/partidos?intervalo=jornada&jornada=3')
        expect(document.cookie).toContain('partidos_intervalo=jornada')
      })

      it('sin desplegable Jornada: ‹ Jornada N › empieza en la del próximo partido pendiente', () => {
        renderizar({ ...EN_JORNADA, filtrosIniciales: AL_ENTRAR })
        // «Todas» solo es opción del desplegable Jornada.
        expect(screen.queryByRole('option', { name: 'Todas' })).not.toBeInTheDocument()
        // Infantil (jornada 4) juega antes que Cadete (jornada 3).
        expect(screen.getAllByRole('button', { name: 'Jornada anterior' })[0].nextElementSibling).toHaveTextContent('Jornada 4')
        expect(ordenLista()).toEqual(['Infantil Verde'])
        expect(screen.getAllByRole('button', { name: 'Jornada siguiente' })[0]).toBeDisabled()
      })

      it('las flechas cambian de jornada sin recargar y «Hoy» vuelve a la del próximo partido', () => {
        renderizar({ ...EN_JORNADA, filtrosIniciales: AL_ENTRAR })
        fireEvent.click(screen.getAllByRole('button', { name: 'Jornada anterior' })[0])
        expect(ordenLista()).toEqual(['Cadete Negro'])
        expect(window.location.search).toBe('?intervalo=jornada&jornada=3')
        expect(screen.getAllByRole('button', { name: 'Jornada anterior' })[0]).toBeDisabled()
        expect(push).not.toHaveBeenCalled()

        fireEvent.click(screen.getAllByRole('button', { name: 'Hoy' })[0])
        expect(ordenLista()).toEqual(['Infantil Verde'])
        expect(window.location.search).toBe('?intervalo=jornada')
      })

      it('al volver a Semana, el filtro Jornada reaparece en «Todas»', () => {
        renderizar({ ...EN_JORNADA, filtrosIniciales: { ...AL_ENTRAR, jornada: '3' } })
        fireEvent.change(screen.getAllByRole('combobox', { name: 'Periodo' })[0], { target: { value: 'semana' } })
        expect(push).toHaveBeenLastCalledWith('/admin/partidos?intervalo=semana')
        expect(document.cookie).toContain('partidos_intervalo=semana')
      })

      it('sin temporada activa, como Temporada', () => {
        renderizar({ ...EN_JORNADA, temporadaNombre: null, partidos: [] })
        expect(screen.getByText('Sin temporada activa')).toBeInTheDocument()
      })

      it('en móvil, sin desplegable Jornada en el panel y ‹ Jornada N › fuera, que navega sin abrirlo (feature #810)', () => {
        renderizar({ ...EN_JORNADA, filtrosIniciales: AL_ENTRAR })
        fireEvent.click(screen.getByRole('button', { name: /^Filtros \(\d+\)$/ }))
        const panel = screen.getByRole('dialog', { name: 'Filtros' })
        expect(within(panel).queryByRole('combobox', { name: 'Jornada' })).not.toBeInTheDocument()
        expect(within(panel).queryByRole('button', { name: 'Jornada anterior' })).not.toBeInTheDocument()
        fireEvent.click(within(panel).getByRole('button', { name: 'Cerrar' }))

        const [, anteriorMovil] = screen.getAllByRole('button', { name: 'Jornada anterior' })
        expect(anteriorMovil.nextElementSibling).toHaveTextContent('Jornada 4')
        fireEvent.click(anteriorMovil)
        expect(push).not.toHaveBeenCalled()
        expect(ordenLista()).toEqual(['Cadete Negro'])
        expect(window.location.search).toBe('?intervalo=jornada&jornada=3')
      })
    })

    describe('Guardar en calendario', () => {
      it('en cada partido pendiente (no en los jugados), en todos los modos; pregunta en qué calendario', () => {
        renderizar({ modo: 'publico', actualizarResultado: undefined, ruta: '/cv-collado-villalba/', entrenadores: [], nombreClub: 'CV Collado Villalba' })
        expect(within(filaDe('Alevín Blanco')).queryByRole('button', { name: 'Guardar en calendario' })).not.toBeInTheDocument()

        fireEvent.click(within(filaDe('Cadete Negro')).getByRole('button', { name: 'Guardar en calendario' }))
        const dialogo = screen.getByRole('dialog', { name: 'Guardar en calendario' })
        expect(within(dialogo).getByText('Voleibol: Cadete Negro vs Leganés')).toBeInTheDocument()
        expect(within(dialogo).getByRole('link', { name: /Google Calendar/ }).getAttribute('href')).toMatch(/^https:\/\/calendar\.google\.com\//)
        expect(within(dialogo).getByRole('link', { name: /Outlook/ }).getAttribute('href')).toMatch(/^https:\/\/outlook\.live\.com\//)
        expect(within(dialogo).getByRole('button', { name: /Apple Calendar/ })).toBeInTheDocument()
        const google = new URL(within(dialogo).getByRole('link', { name: /Google Calendar/ }).getAttribute('href')!)
        expect(google.searchParams.get('details')).toMatch(/^CV Collado Villalba · Federadas/)
        // No abre el detalle del partido.
        expect(screen.queryByText('Información del partido')).not.toBeInTheDocument()
      })

      it('también en el detalle de un partido pendiente', () => {
        renderizar()
        fireEvent.click(within(filaDe('Cadete Negro')).getAllByRole('button')[0])
        expect(screen.getByText('Información del partido')).toBeInTheDocument()
        expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar en calendario' })).toBeInTheDocument()
      })

      it('no en un partido con fecha por confirmar', () => {
        renderizar({ partidos: [partido({ fechaPorConfirmar: true })] })
        expect(screen.queryByRole('button', { name: 'Guardar en calendario' })).not.toBeInTheDocument()
      })
    })
  })

  describe('filtro «Tipo de liga» (feature #1088)', () => {
    const FEDERADO = { ...CADETE, tipoLiga: 'federado' }
    const ADS = { ...INFANTIL, tipoLiga: 'ads' }
    const NACIONAL = { ...ALEVIN_FINALIZADO, tipoLiga: 'nacional' }
    const SIN_TIPO = partido({ id: 'p4', equipoId: 'eq-sin-tipo', equipoNombre: 'Juvenil Gris', tipoLiga: null, fechaHora: construirFechaHora(zona, '2031-10-11', '10:00') })
    const EQUIPOS_CON_TIPO = [
      { id: 'eq-alevin', nombre: 'Alevín Blanco', tipoLiga: 'nacional' },
      { id: 'eq-cadete', nombre: 'Cadete Negro', tipoLiga: 'federado' },
      { id: 'eq-infantil', nombre: 'Infantil Verde', tipoLiga: 'ads' },
    ]

    function conTipos(props: Partial<Parameters<typeof PartidosExplorer>[0]> = {}) {
      return renderizar({ ...EN_MES_ACTUAL, partidos: [FEDERADO, ADS, NACIONAL], equipos: EQUIPOS_CON_TIPO, ...props })
    }

    function campoTipo(): HTMLElement {
      return screen.getByRole('button', { name: /^Tipo de liga:/ })
    }

    function marcar(tipo: string) {
      fireEvent.click(campoTipo())
      fireEvent.click(screen.getByRole('checkbox', { name: tipo }))
    }

    it('de entrada están marcados Federado y Nacional: los partidos de ADS no se ven', () => {
      conTipos()

      expect(campoTipo()).toHaveAccessibleName('Tipo de liga: Federado, Nacional')
      expect(ordenLista()).toEqual(['Cadete Negro', 'Alevín Blanco'])
      expect(screen.getAllByText('2 resultados').length).toBeGreaterThan(0)
    })

    it('marcar ADS muestra sus partidos y lo guarda en la URL; desmarcarlo vuelve a la de entrada', () => {
      conTipos()

      marcar('ADS')
      expect(ordenLista()).toEqual(['Infantil Verde', 'Cadete Negro', 'Alevín Blanco'])
      expect(new URLSearchParams(window.location.search).get('tipo')).toBe('federado,ads,nacional')

      fireEvent.click(screen.getByRole('checkbox', { name: 'ADS' }))
      expect(ordenLista()).toEqual(['Cadete Negro', 'Alevín Blanco'])
      expect(new URLSearchParams(window.location.search).has('tipo')).toBe(false)
    })

    it('el tipo de la URL manda; uno que no existe se ignora', () => {
      const { unmount } = conTipos({ filtrosIniciales: { ...SIN_FILTROS, tipo: 'ads' } })
      expect(ordenLista()).toEqual(['Infantil Verde'])
      unmount()

      conTipos({ filtrosIniciales: { ...SIN_FILTROS, tipo: 'otro' } })
      expect(ordenLista()).toEqual(['Cadete Negro', 'Alevín Blanco'])
    })

    it('el último tipo marcado no se puede desmarcar', () => {
      conTipos({ filtrosIniciales: { ...SIN_FILTROS, tipo: 'ads' } })
      fireEvent.click(campoTipo())

      expect(screen.getByRole('checkbox', { name: 'ADS' })).toBeDisabled()
      expect(screen.getByRole('checkbox', { name: 'Federado' })).toBeEnabled()
    })

    it('elegir un equipo concreto prevalece sobre el tipo: se ven sus partidos aunque su tipo esté desmarcado', () => {
      conTipos()

      cambiarFiltro('Equipo', 'eq-infantil')
      expect(ordenLista()).toEqual(['Infantil Verde'])
    })

    it('la clasificación de la derecha sigue el filtro: solo los equipos de los tipos marcados', () => {
      const clasificaciones = [
        ...CLASIFICACIONES,
        { equipoId: 'eq-alevin', competicionId: 'c-alevin', competicionEtiqueta: 'Liga alevín', filas: [fila('Alevín Blanco', 1, 'eq-alevin')] },
      ]
      conTipos({ clasificaciones, equiposClasificacion: EQUIPOS_CON_TIPO })

      // Infantil (ADS) fuera: quedan Alevín (Nacional) y Cadete (Federado).
      const selector = screen.getByRole('combobox', { name: 'Equipo de la clasificación' })
      expect([...(selector as HTMLSelectElement).options].map((o) => o.text)).toEqual(['Alevín Blanco', 'Cadete Negro'])

      marcar('ADS')
      expect([...(screen.getByRole('combobox', { name: 'Equipo de la clasificación' }) as HTMLSelectElement).options].map((o) => o.text)).toEqual([
        'Alevín Blanco',
        'Cadete Negro',
        'Infantil Verde',
      ])
    })

    it('con un equipo ADS elegido en «Equipo», su clasificación se ve aunque ADS esté desmarcado', () => {
      conTipos({ clasificaciones: CLASIFICACIONES, equiposClasificacion: EQUIPOS_CON_TIPO })

      cambiarFiltro('Equipo', 'eq-infantil')
      expect(screen.getByText('Liga infantil', { exact: false })).toBeInTheDocument()
    })

    it('un partido sin tipo de liga se ve siempre', () => {
      conTipos({ partidos: [FEDERADO, ADS, SIN_TIPO] })

      expect(screen.getAllByRole('listitem')).toHaveLength(2)
      expect(filaDe('Juvenil Gris')).toBeInTheDocument()
    })

    it('con un solo tipo entre los equipos, el filtro no se ofrece', () => {
      conTipos({ equipos: EQUIPOS_CON_TIPO.map((e) => ({ ...e, tipoLiga: 'federado' })) })

      expect(screen.queryByRole('button', { name: /^Tipo de liga:/ })).not.toBeInTheDocument()
      expect(ordenLista()).toEqual(['Infantil Verde', 'Cadete Negro', 'Alevín Blanco'])
    })

    it('sin equipos Federado ni Nacional, entran marcados todos los tipos', () => {
      conTipos({
        partidos: [ADS, SIN_TIPO],
        equipos: [
          { id: 'eq-infantil', nombre: 'Infantil Verde', tipoLiga: 'ads' },
          { id: 'eq-sin-tipo', nombre: 'Juvenil Gris', tipoLiga: 'adultos' },
        ],
      })

      expect(campoTipo()).toHaveAccessibleName('Tipo de liga: Todos')
      expect(filaDe('Infantil Verde')).toBeInTheDocument()
    })

    it('«Quitar filtros» marca todos los tipos', () => {
      conTipos({ filtrosIniciales: { ...SIN_FILTROS, jornada: '9' } })
      expect(screen.getByText('Demasiados filtros')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }))
      expect(ordenLista()).toEqual(['Infantil Verde', 'Cadete Negro', 'Alevín Blanco'])
      expect(campoTipo()).toHaveAccessibleName('Tipo de liga: Todos')
    })

    describe('en móvil', () => {
      function abrirPanel(): HTMLElement {
        fireEvent.click(screen.getByRole('button', { name: /^Filtros \(\d+\)$/ }))
        return screen.getByRole('dialog', { name: 'Filtros' })
      }

      it('«Filtros (n)» cuenta el tipo mientras no estén todos marcados; en el panel va el primero, en la misma fila que Equipo', () => {
        conTipos()
        expect(screen.getByRole('button', { name: 'Filtros (1)' })).toBeInTheDocument()

        const panel = abrirPanel()
        const campo = within(panel).getByRole('button', { name: 'Tipo de liga: Federado, Nacional' })
        // Rejilla de 2 columnas: Tipo de liga | Equipo, y debajo Jornada | Sede.
        const rejilla = campo.closest('.grid')!
        expect(rejilla.children[0]).toContainElement(campo)
        expect(rejilla.children[1]).toContainElement(within(panel).getByRole('combobox', { name: 'Equipo' }))
        expect(rejilla.children[2]).toContainElement(within(panel).getByRole('combobox', { name: 'Jornada' }))
        expect(rejilla.children[3]).toContainElement(within(panel).getByRole('combobox', { name: 'Sede' }))
      })

      it('las casillas no se aplican hasta «Aplicar»; «Limpiar filtros» las marca todas', () => {
        conTipos()
        const panel = abrirPanel()

        fireEvent.click(within(panel).getByRole('button', { name: /^Tipo de liga:/ }))
        fireEvent.click(within(panel).getByRole('checkbox', { name: 'ADS' }))
        expect(ordenLista()).toEqual(['Cadete Negro', 'Alevín Blanco'])
        fireEvent.click(within(panel).getByRole('button', { name: 'Aplicar' }))
        expect(ordenLista()).toEqual(['Infantil Verde', 'Cadete Negro', 'Alevín Blanco'])
        // Con los tres tipos marcados ya no hay filtro de tipo activo.
        expect(screen.getByRole('button', { name: 'Filtros (0)' })).toBeInTheDocument()

        const otraVez = abrirPanel()
        fireEvent.click(within(otraVez).getByRole('button', { name: /^Tipo de liga:/ }))
        fireEvent.click(within(otraVez).getByRole('checkbox', { name: 'Federado' }))
        expect(within(otraVez).getByRole('button', { name: 'Tipo de liga: ADS, Nacional' })).toBeInTheDocument()
        fireEvent.click(within(otraVez).getByRole('button', { name: 'Limpiar filtros' }))
        expect(within(otraVez).getByRole('button', { name: 'Tipo de liga: Todos' })).toBeInTheDocument()
      })
    })
  })
})

// Feature #1089: un partido entre dos equipos del club (un derbi) llega con una fila por equipo y se
// ve una sola vez, con los dos nombres en negrita.
describe('PartidosExplorer: derbi entre dos equipos del club', () => {
  const DERBI_DEL_CADETE = partido({ id: 'd1', rival: 'Infantil Verde', derbiClave: 'prov:77' })
  const DERBI_DEL_INFANTIL = partido({ id: 'd2', equipoId: 'eq-infantil', equipoNombre: 'Infantil Verde', rival: 'Cadete Negro', esLocal: false, derbiClave: 'prov:77' })
  const CONTRA_UN_EXTERNO = partido({ id: 'ext', rival: 'Leganés', fechaHora: construirFechaHora(zona, '2031-10-09', '18:00') })

  const esNegrita = (el: HTMLElement) => el.classList.contains('font-semibold')

  it('con «Equipo: Todos» sale una sola vez, con el rival, que es del club, en negrita', () => {
    renderizar({ partidos: [DERBI_DEL_CADETE, DERBI_DEL_INFANTIL, CONTRA_UN_EXTERNO] })

    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    const derbi = filaDe('Infantil Verde')
    expect(within(derbi).getAllByText('Infantil Verde').some(esNegrita)).toBe(true)
    expect(within(derbi).getAllByText('Cadete Negro').some(esNegrita)).toBe(true)
  })

  it('con un equipo elegido se ve desde ese equipo', () => {
    renderizar({ partidos: [DERBI_DEL_CADETE, DERBI_DEL_INFANTIL, CONTRA_UN_EXTERNO], filtrosIniciales: { ...SIN_FILTROS, equipo: 'eq-infantil' } })

    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(screen.queryByText('Leganés')).not.toBeInTheDocument()
    const derbi = filaDe('Infantil Verde')
    expect(within(derbi).getAllByText('Cadete Negro').some(esNegrita)).toBe(true)
  })

  it('un rival externo no va en negrita', () => {
    renderizar({ partidos: [CONTRA_UN_EXTERNO] })

    expect(within(filaDe('Cadete Negro')).getAllByText('Leganés').some(esNegrita)).toBe(false)
  })

  it('un entrenador que solo lleva uno de los dos equipos ve el derbi una vez, con el rival en negrita', () => {
    renderizar({ modo: 'entrenador', partidos: [DERBI_DEL_CADETE] })

    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(within(filaDe('Cadete Negro')).getAllByText('Infantil Verde').some(esNegrita)).toBe(true)
  })
})

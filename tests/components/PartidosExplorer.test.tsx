import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import PartidosExplorer from '@/app/admin/partidos/PartidosExplorer'
import { actualizarResultadoPartidoAction } from '@/app/admin/temporadas/competicionesActions'
import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import { construirFechaHora, construirFechaHoraDeHoy } from '@/lib/zonaHoraria'

const refresh = vi.fn()
const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push }),
}))

vi.mock('@/app/admin/temporadas/competicionesActions', () => ({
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
    fechaHora: construirFechaHora('2031-10-08', '18:00'),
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
  fechaHora: construirFechaHora('2031-10-06', '10:00'),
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
  fechaHora: construirFechaHora('2031-10-10', '12:00'),
  estado: 'finalizado',
  jornada: '3',
  setsFavor: 3,
  setsContra: 1,
  competicionEtiqueta: null,
  entrenadorId: null,
  entrenadorNombre: null,
})

const EQUIPOS = [
  { id: 'eq-alevin', nombre: 'Alevín Blanco' },
  { id: 'eq-cadete', nombre: 'Cadete Negro' },
  { id: 'eq-infantil', nombre: 'Infantil Verde' },
]

const ENTRENADORES = [
  { id: 'ent-ana', nombre: 'Ana Pérez' },
  { id: 'ent-luis', nombre: 'Luis Gómez' },
]

const SIN_FILTROS = { equipo: 'todos', jornada: 'todos', sede: 'todos', entrenador: 'todos', orden: 'fecha-asc' } as const

function renderizar(props: Partial<Parameters<typeof PartidosExplorer>[0]> = {}) {
  return render(
    <PartidosExplorer
      partidos={[CADETE, INFANTIL, ALEVIN_FINALIZADO]}
      equipos={EQUIPOS}
      entrenadores={ENTRENADORES}
      intervalo="semana"
      navegacion={{ rangoTexto: '6 oct – 12 oct', inicioAnterior: '2031-09-29', inicioSiguiente: '2031-10-13' }}
      temporadaNombre="2031-2032"
      filtrosIniciales={SIN_FILTROS}
      {...props}
    />
  )
}

/** Nombres de los partidos en el orden de la tabla de escritorio. */
function ordenTabla(): string[] {
  const tabla = screen.getByRole('table')
  return within(tabla)
    .getAllByText(/ vs /)
    .map((el) => el.textContent ?? '')
}

function cambiarFiltro(etiqueta: string, valor: string) {
  const select = screen.getByText(etiqueta, { selector: 'span' }).parentElement!.querySelector('select')!
  fireEvent.change(select, { target: { value: valor } })
}

describe('PartidosExplorer (feature #632)', () => {
  it('lista los partidos por fecha ascendente, con competición, lugar, jornada y estado', () => {
    renderizar()

    expect(ordenTabla()).toEqual(['Infantil Verde vs Alcorcón', 'Cadete Negro vs Leganés', 'Alevín Blanco vs Getafe'])
    const tabla = screen.getByRole('table')
    expect(within(tabla).getByText('Federadas · cadete · femenino · 1ª DIVISIÓN · A')).toBeInTheDocument()
    expect(within(tabla).getAllByText('Local · Príncipe de Asturias · Cancha 1', { selector: 'span' })).toHaveLength(2)
    expect(within(tabla).getByText('Pabellón de Alcorcón', { selector: 'span' })).toBeInTheDocument()
    expect(within(tabla).getAllByRole('columnheader').map((th) => th.textContent?.trim()).slice(0, 3)).toEqual(['Fecha', 'Jornada', 'Partido'])
    expect(within(tabla).getAllByText('3', { selector: 'span' })).toHaveLength(2)
    expect(within(tabla).getByText('4', { selector: 'span' })).toBeInTheDocument()
    // Feature #696: la jornada tiene su columna, ya no se repite bajo "equipo vs rival".
    expect(within(tabla).queryByText('Jornada 3')).not.toBeInTheDocument()
    expect(within(tabla).getByText('Finalizado')).toBeInTheDocument()
    expect(within(tabla).getByText('3 - 1')).toBeInTheDocument()
  })

  it('un partido que la federación aún no ha programado se muestra como "Fecha y hora por confirmar" (feature #689)', () => {
    const sinProgramar = partido({
      id: 'p4',
      rival: 'Móstoles',
      fechaHora: construirFechaHora('2031-10-12', '00:00'),
      fechaPorConfirmar: true,
      estado: 'pendiente_programacion',
    })
    renderizar({ partidos: [CADETE, sinProgramar] })

    const tabla = screen.getByRole('table')
    expect(within(tabla).getByText('Fecha y hora por confirmar')).toBeInTheDocument()
    expect(within(tabla).queryByText('00:00')).not.toBeInTheDocument()
    expect(within(tabla).getByText('18:00')).toBeInTheDocument()
  })

  it('las cabeceras Fecha, Partido y Competición ordenan (sin competición al final) y guardan el orden en la URL', () => {
    renderizar()
    const tabla = screen.getByRole('table')

    fireEvent.click(within(tabla).getByRole('button', { name: /Partido/ }))
    expect(ordenTabla()).toEqual(['Alevín Blanco vs Getafe', 'Cadete Negro vs Leganés', 'Infantil Verde vs Alcorcón'])

    fireEvent.click(within(tabla).getByRole('button', { name: /Partido/ }))
    expect(ordenTabla()).toEqual(['Infantil Verde vs Alcorcón', 'Cadete Negro vs Leganés', 'Alevín Blanco vs Getafe'])

    fireEvent.click(within(tabla).getByRole('button', { name: /Fecha/ }))
    expect(ordenTabla()).toEqual(['Infantil Verde vs Alcorcón', 'Cadete Negro vs Leganés', 'Alevín Blanco vs Getafe'])
    fireEvent.click(within(tabla).getByRole('button', { name: /Fecha/ }))
    expect(ordenTabla()).toEqual(['Alevín Blanco vs Getafe', 'Cadete Negro vs Leganés', 'Infantil Verde vs Alcorcón'])
    expect(window.location.search).toBe('?orden=fecha-desc')

    fireEvent.click(within(tabla).getByRole('button', { name: /Competición/ }))
    expect(ordenTabla()).toEqual(['Cadete Negro vs Leganés', 'Infantil Verde vs Alcorcón', 'Alevín Blanco vs Getafe'])
    fireEvent.click(within(tabla).getByRole('button', { name: /Competición/ }))
    expect(ordenTabla()).toEqual(['Infantil Verde vs Alcorcón', 'Cadete Negro vs Leganés', 'Alevín Blanco vs Getafe'])
    expect(window.location.search).toBe('?orden=competicion-desc')
  })

  it('la cabecera Jornada ordena en orden numérico, sin jornada al final y empates por fecha (feature #696)', () => {
    const jornada10 = partido({ id: 'p4', equipoId: 'eq-senior', equipoNombre: 'Senior Rojo', rival: 'Parla', jornada: '10' })
    const sinJornada = partido({ id: 'p5', equipoId: 'eq-juvenil', equipoNombre: 'Juvenil Azul', rival: 'Pinto', jornada: null })
    renderizar({ partidos: [CADETE, INFANTIL, ALEVIN_FINALIZADO, jornada10, sinJornada] })
    const tabla = screen.getByRole('table')

    fireEvent.click(within(tabla).getByRole('button', { name: /Jornada/ }))
    expect(ordenTabla()).toEqual([
      'Cadete Negro vs Leganés',
      'Alevín Blanco vs Getafe',
      'Infantil Verde vs Alcorcón',
      'Senior Rojo vs Parla',
      'Juvenil Azul vs Pinto',
    ])
    expect(window.location.search).toBe('?orden=jornada-asc')

    fireEvent.click(within(tabla).getByRole('button', { name: /Jornada/ }))
    expect(ordenTabla()).toEqual([
      'Senior Rojo vs Parla',
      'Infantil Verde vs Alcorcón',
      'Cadete Negro vs Leganés',
      'Alevín Blanco vs Getafe',
      'Juvenil Azul vs Pinto',
    ])
    expect(window.location.search).toBe('?orden=jornada-desc')
  })

  it('arranca con el orden por jornada de la URL', () => {
    renderizar({ filtrosIniciales: { ...SIN_FILTROS, orden: 'jornada-desc' } })
    expect(ordenTabla()).toEqual(['Infantil Verde vs Alcorcón', 'Cadete Negro vs Leganés', 'Alevín Blanco vs Getafe'])
  })

  it('no hay desplegable "Ordenar por"', () => {
    renderizar()
    expect(screen.queryByText('Ordenar por')).not.toBeInTheDocument()
  })

  it('filtra por equipo y por jornada, y guarda los filtros en la URL', () => {
    renderizar()

    cambiarFiltro('Equipo', 'eq-cadete')
    expect(ordenTabla()).toEqual(['Cadete Negro vs Leganés'])
    expect(window.location.search).toBe('?equipo=eq-cadete')

    cambiarFiltro('Equipo', 'todos')
    cambiarFiltro('Jornada', '3')
    expect(ordenTabla()).toEqual(['Cadete Negro vs Leganés', 'Alevín Blanco vs Getafe'])
  })

  it('filtra por sede local o visitante, y lo guarda en la URL (feature #636)', () => {
    renderizar()

    cambiarFiltro('Sede', 'visitante')
    expect(ordenTabla()).toEqual(['Infantil Verde vs Alcorcón'])
    expect(window.location.search).toBe('?sede=visitante')

    cambiarFiltro('Sede', 'local')
    expect(ordenTabla()).toEqual(['Cadete Negro vs Leganés', 'Alevín Blanco vs Getafe'])
  })

  it('muestra el entrenador responsable de cada partido y filtra por él o por "Sin asignar" (feature #636)', () => {
    renderizar()
    const tabla = screen.getByRole('table')
    expect(within(tabla).getByText('Luis Gómez')).toBeInTheDocument()
    expect(within(tabla).getByText('Sin asignar')).toBeInTheDocument()

    cambiarFiltro('Entrenador', 'ent-ana')
    expect(ordenTabla()).toEqual(['Cadete Negro vs Leganés'])
    expect(window.location.search).toBe('?entrenador=ent-ana')

    cambiarFiltro('Entrenador', 'sin-asignar')
    expect(ordenTabla()).toEqual(['Alevín Blanco vs Getafe'])
  })

  it('el intervalo y el selector de semana van en la misma barra que los filtros (feature #636)', () => {
    renderizar()
    const selectorEquipo = screen.getByText('Equipo', { selector: 'span' }).parentElement!.querySelector('select')!
    const barra = selectorEquipo.closest('.p-4')!
    expect(within(barra as HTMLElement).getByRole('button', { name: 'Semana siguiente' })).toBeInTheDocument()
    expect(within(barra as HTMLElement).getByRole('button', { name: 'Mes' })).toBeInTheDocument()
  })

  it('cambiar de semana o de intervalo conserva los filtros', () => {
    renderizar({ filtrosIniciales: { ...SIN_FILTROS, equipo: 'eq-cadete' } })

    fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    expect(push).toHaveBeenLastCalledWith('/admin/partidos?inicio=2031-10-13&equipo=eq-cadete')

    fireEvent.click(screen.getByRole('button', { name: 'Mes' }))
    expect(push).toHaveBeenLastCalledWith('/admin/partidos?intervalo=mes&equipo=eq-cadete')
  })

  it('temporada: sin selector de semana, con el nombre de la temporada', () => {
    renderizar({ intervalo: 'temporada', navegacion: null })

    expect(screen.queryByRole('button', { name: 'Semana siguiente' })).not.toBeInTheDocument()
    expect(screen.getByText('Temporada 2031-2032')).toBeInTheDocument()
  })

  it('temporada sin temporada activa: estado vacío', () => {
    renderizar({ intervalo: 'temporada', navegacion: null, temporadaNombre: null, partidos: [] })

    expect(screen.getByText('Sin temporada activa')).toBeInTheDocument()
  })

  it('sin partidos en el intervalo: estado vacío', () => {
    renderizar({ partidos: [] })

    expect(screen.getByText('No hay partidos en este intervalo.')).toBeInTheDocument()
  })

  it('"Ver detalle" abre el detalle de próximo partido sin "¿Asistirás?" o el de partido jugado', () => {
    renderizar({ partidos: [CADETE] })
    fireEvent.click(screen.getAllByRole('button', { name: 'Ver detalle' })[0])
    expect(screen.getByText('Información del partido')).toBeInTheDocument()
    expect(screen.getByText('Ver en Google Maps')).toBeInTheDocument()
    expect(screen.queryByText('¿Asistirás?')).not.toBeInTheDocument()
  })

  it('"Ver detalle" de un partido finalizado abre el detalle de partido jugado', () => {
    renderizar({ partidos: [ALEVIN_FINALIZADO] })
    fireEvent.click(screen.getAllByRole('button', { name: 'Ver detalle' })[0])
    expect(screen.getByText('Información del partido')).toBeInTheDocument()
    expect(screen.queryByText('Ver en Google Maps')).not.toBeInTheDocument()
  })

  describe('Actualizar resultado (mismo criterio que "Hoy en el club", issue #620)', () => {
    const EN_JUEGO = partido({ id: 'en-juego', fechaHora: construirFechaHoraDeHoy('00:00'), resultadoSincronizable: true })

    it('solo en un partido ya empezado, no finalizado y sincronizable', () => {
      renderizar({ partidos: [EN_JUEGO, CADETE, partido({ id: 'no-sinc', fechaHora: construirFechaHoraDeHoy('00:00') })] })

      // Tabla + tarjeta móvil del mismo partido.
      expect(screen.getAllByRole('button', { name: 'Actualizar resultado' })).toHaveLength(2)
    })

    it('también en un partido de un día anterior que sigue sin resultado', () => {
      renderizar({ partidos: [partido({ id: 'domingo', fechaHora: construirFechaHora('2020-10-04', '20:00'), resultadoSincronizable: true })] })

      expect(screen.getAllByRole('button', { name: 'Actualizar resultado' })).toHaveLength(2)
    })

    it('al pulsarlo actualiza ese partido y refresca; si falla, muestra el error', async () => {
      vi.mocked(actualizarResultadoPartidoAction).mockResolvedValueOnce({ ok: true })
      renderizar({ partidos: [EN_JUEGO] })

      fireEvent.click(screen.getAllByRole('button', { name: 'Actualizar resultado' })[0])
      await waitFor(() => expect(refresh).toHaveBeenCalled())
      expect(actualizarResultadoPartidoAction).toHaveBeenCalledWith('en-juego')

      vi.mocked(actualizarResultadoPartidoAction).mockResolvedValueOnce({ ok: false, error: 'Espera unos minutos' })
      fireEvent.click(screen.getAllByRole('button', { name: 'Actualizar resultado' })[0])
      expect(await screen.findByRole('alert')).toHaveTextContent('Espera unos minutos')
    })
  })
})

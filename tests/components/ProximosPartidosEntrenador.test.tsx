import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ProximosPartidosEntrenador from '@/components/entrenador/ProximosPartidosEntrenador'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'

// Bugfix #686: `DetalleProximoPartidoModal` refresca la página al guardar.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

function partido(id: string, equipoNombre: string, rival: string, diasDesdeHoy: number, extra: Partial<PartidoCalendarioDeportista> = {}): PartidoCalendarioDeportista {
  const fecha = new Date(Date.now() + diasDesdeHoy * 24 * 60 * 60 * 1000)
  return {
    id,
    eventoId: `evento-${id}`,
    rival,
    esLocal: true,
    fechaHora: fecha.toISOString(),
    duracionMinutos: 90,
    estado: 'confirmado',
    equipoId: `equipo-${equipoNombre}`,
    equipoNombre,
    tipoLiga: 'federado',
    categoria: 'cadete',
    competicionGrupo: 'Grupo A',
    tipoCompeticion: null,
    jornada: null,
    lugar: null,
    direccion: null,
    pabellonNombre: 'Príncipe de Asturias',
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
    ...extra,
  }
}

// Partidos de dos equipos distintos del mismo entrenador, en orden cronológico (como los sirve la consulta).
const PARTIDOS = [
  partido('p1', 'Cadete Negro', 'Leganés', 2),
  partido('p2', 'Juvenil Verde', 'Torrejón', 3, { esLocal: false, lugar: 'Kike Blas', pabellonNombre: null, tipoLiga: 'ads' }),
  partido('p3', 'Cadete Negro', 'Getafe', 9),
]

describe('ProximosPartidosEntrenador', () => {
  it('muestra título, "Ver todas" y los 2 próximos partidos de todos los equipos, sin selector de equipo', () => {
    render(<ProximosPartidosEntrenador partidos={PARTIDOS} />)

    expect(screen.getByRole('heading', { name: 'Próximos partidos' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver todas' })).toBeInTheDocument()
    expect(screen.getByText('Cadete Negro vs Leganés')).toBeInTheDocument()
    expect(screen.getByText('Juvenil Verde vs Torrejón')).toBeInTheDocument()
    expect(screen.queryByText('Cadete Negro vs Getafe')).not.toBeInTheDocument()
    expect(screen.getByText('Local · Príncipe de Asturias')).toBeInTheDocument()
    expect(screen.getByText('Kike Blas')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('un descanso (rival «DESCANSA») no cuenta como próximo partido: lo ocupa el siguiente real', () => {
    render(<ProximosPartidosEntrenador partidos={[partido('d', 'Cadete Negro', 'DESCANSA', 1), ...PARTIDOS]} />)

    expect(screen.queryByText(/Descansa esta jornada/)).not.toBeInTheDocument()
    expect(screen.getByText('Cadete Negro vs Leganés')).toBeInTheDocument()
    expect(screen.getByText('Juvenil Verde vs Torrejón')).toBeInTheDocument()
  })

  it('abre el detalle de un partido futuro sin el bloque "¿Asistirás?"', () => {
    render(<ProximosPartidosEntrenador partidos={PARTIDOS} />)

    fireEvent.click(screen.getByText('Cadete Negro vs Leganés'))

    expect(screen.getByText('Información del partido')).toBeInTheDocument()
    expect(screen.queryByText('¿Asistirás?')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()
  })

  it('"Ver todas" abre el calendario completo y su detalle tampoco pide asistencia', () => {
    render(<ProximosPartidosEntrenador partidos={PARTIDOS} />)

    fireEvent.click(screen.getByRole('button', { name: 'Ver todas' }))
    expect(screen.getByRole('button', { name: 'Mes anterior' })).toBeInTheDocument()

    // Fila del modal de calendario (la tarjeta de detrás también la lista):
    // la última coincidencia es la del modal, que se monta después.
    const filas = screen.getAllByText('Cadete Negro vs Leganés')
    fireEvent.click(filas[filas.length - 1])

    expect(screen.getByText('Información del partido')).toBeInTheDocument()
    expect(screen.queryByText('¿Asistirás?')).not.toBeInTheDocument()
  })

  it('un partido sin programar se muestra como "Fecha y hora por confirmar" en la fila y en su detalle (feature #689)', () => {
    const sinProgramar = partido('p4', 'Cadete Negro', 'Móstoles', 2, { fechaPorConfirmar: true, estado: 'pendiente_programacion' })
    render(<ProximosPartidosEntrenador partidos={[sinProgramar]} />)

    expect(screen.getByText('Fecha y hora por confirmar')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Cadete Negro vs Móstoles'))

    expect(screen.getByText('Información del partido')).toBeInTheDocument()
    expect(screen.getAllByText(/^Fecha y hora por confirmar/)).toHaveLength(2)
    expect(screen.queryByText(/00:00/)).not.toBeInTheDocument()
  })

  it('sin partidos muestra EmptyState', () => {
    render(<ProximosPartidosEntrenador partidos={[]} />)

    expect(screen.getByText('Sin partidos')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver todas' })).not.toBeInTheDocument()
  })
})

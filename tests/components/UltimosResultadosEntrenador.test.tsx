import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import UltimosResultadosEntrenador from '@/components/entrenador/UltimosResultadosEntrenador'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'

function partido(id: string, equipoNombre: string, rival: string, diasDesdeHoy: number, extra: Partial<PartidoCalendarioDeportista> = {}): PartidoCalendarioDeportista {
  const fecha = new Date(Date.now() + diasDesdeHoy * 24 * 60 * 60 * 1000)
  return {
    id,
    eventoId: `evento-${id}`,
    rival,
    esLocal: true,
    fechaHora: fecha.toISOString(),
    duracionMinutos: 90,
    estado: 'finalizado',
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
    setsFavor: 3,
    setsContra: 1,
    detalleSets: null,
    ...extra,
  }
}

// Partidos de dos equipos distintos del mismo entrenador, en orden cronológico (como los sirve la consulta).
const PARTIDOS = [
  partido('p1', 'Cadete Negro', 'Leganés', -14, { jornada: '1' }),
  partido('p2', 'Juvenil Verde', 'Torrejón', -7, { esLocal: false, lugar: 'Kike Blas', pabellonNombre: null, tipoLiga: 'ads', setsFavor: 0, setsContra: 3, jornada: '2' }),
  partido('p3', 'Cadete Negro', 'Getafe', 5, { estado: 'confirmado', setsFavor: null, setsContra: null }),
]

describe('UltimosResultadosEntrenador', () => {
  it('muestra solo los resultados de todos los equipos, del más reciente al más antiguo, sin selector de equipo', () => {
    render(<UltimosResultadosEntrenador partidos={PARTIDOS} />)

    expect(screen.getByRole('heading', { name: 'Últimos resultados' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver todos' })).toBeInTheDocument()

    const filas = screen.getAllByText(/ vs /).map((el) => el.textContent)
    expect(filas).toEqual(['Jornada 2 · Juvenil Verde vs Torrejón', 'Jornada 1 · Cadete Negro vs Leganés'])
    expect(screen.queryByText(/Getafe/)).not.toBeInTheDocument()
    expect(screen.getByText('0 - 3')).toBeInTheDocument()
    expect(screen.getByText('3 - 1')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('abre el detalle del partido jugado con la instalación', () => {
    render(<UltimosResultadosEntrenador partidos={PARTIDOS} />)

    fireEvent.click(screen.getByText(/Juvenil Verde vs Torrejón/))

    const dialogo = screen.getByRole('dialog')
    expect(within(dialogo).getByText('Instalación')).toBeInTheDocument()
    expect(within(dialogo).getAllByText(/Kike Blas/).length).toBeGreaterThan(0)
  })

  it('"Ver todos" abre el calendario solo con resultados', () => {
    render(<UltimosResultadosEntrenador partidos={PARTIDOS} />)

    fireEvent.click(screen.getByRole('button', { name: 'Ver todos' }))

    const dialogo = screen.getByRole('dialog')
    expect(within(dialogo).getByRole('button', { name: 'Mes anterior' })).toBeInTheDocument()
    expect(within(dialogo).queryByText(/Getafe/)).not.toBeInTheDocument()
  })

  it('sin resultados muestra EmptyState', () => {
    render(<UltimosResultadosEntrenador partidos={[]} />)

    expect(screen.getByText('Sin resultados')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver todos' })).not.toBeInTheDocument()
  })
})

import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import BloqueHoyEnElClub from '@/components/resumen/BloqueHoyEnElClub'
import type { AgendaHoyEntrada } from '@/lib/resumen/obtenerAgendaHoy'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'

function datosPartido(extra: Partial<PartidoCalendarioDeportista> = {}): PartidoCalendarioDeportista {
  return {
    id: 'partido-1',
    eventoId: 'evento-1',
    rival: 'Leganés',
    esLocal: true,
    fechaHora: new Date().toISOString(),
    duracionMinutos: 90,
    estado: 'confirmado',
    equipoId: 'equipo-1',
    equipoNombre: 'Cadete Negro',
    tipoLiga: 'federado',
    categoria: 'cadete',
    competicionGrupo: null,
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
    setsFavor: null,
    setsContra: null,
    detalleSets: null,
    ...extra,
  }
}

const ENTRENAMIENTO: AgendaHoyEntrada = {
  id: '1',
  inicioMinutos: 16 * 60,
  horaInicio: '16:00',
  horaFin: '17:30',
  equipoNombre: 'Infantil A',
  lugar: 'Kike Blas 1',
  pabellonId: 'pabellon-1',
  tipo: 'entrenamiento',
  detalle: 'Entrenamiento',
}

const PARTIDO: AgendaHoyEntrada = {
  id: '2',
  inicioMinutos: 19 * 60 + 30,
  horaInicio: '19:30',
  horaFin: '21:00',
  equipoNombre: 'Cadete Negro',
  lugar: 'Príncipe de Asturias',
  pabellonId: 'pabellon-2',
  tipo: 'partido',
  detalle: 'Partido vs Leganés',
  partido: datosPartido(),
}

const PARTIDO_FINALIZADO: AgendaHoyEntrada = {
  ...PARTIDO,
  id: '4',
  partido: datosPartido({
    estado: 'finalizado',
    setsFavor: 3,
    setsContra: 1,
    detalleSets: [
      { favor: 25, contra: 20 },
      { favor: 17, contra: 25 },
    ],
  }),
}

const PARTIDO_CANCELADO: AgendaHoyEntrada = {
  ...PARTIDO,
  id: '5',
  tipo: 'cancelado',
  detalle: 'Partido cancelado',
  partido: datosPartido({ estado: 'cancelado' }),
}

const CANCELADO: AgendaHoyEntrada = {
  id: '3',
  inicioMinutos: 21 * 60,
  horaInicio: '21:00',
  horaFin: '22:00',
  equipoNombre: 'Senior',
  lugar: 'Kike Blas 1',
  pabellonId: 'pabellon-1',
  tipo: 'cancelado',
  detalle: 'Entrenamiento cancelado',
}

describe('BloqueHoyEnElClub', () => {
  it('muestra la fecha, el total de sesiones y cada fila con su hora, equipo y lugar', () => {
    render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={[ENTRENAMIENTO, PARTIDO]} />)

    expect(screen.getByText('Hoy en el club')).toBeInTheDocument()
    expect(screen.getByText('Lunes, 22 de septiembre')).toBeInTheDocument()
    expect(screen.getByText('2 sesiones')).toBeInTheDocument()
    expect(screen.getByText('16:00')).toBeInTheDocument()
    expect(screen.getByText('Infantil A · Entrenamiento')).toBeInTheDocument()
    expect(screen.getByText('Kike Blas 1')).toBeInTheDocument()
    expect(screen.getByText('Cadete Negro · Partido vs Leganés')).toBeInTheDocument()
  })

  it('en singular cuando solo hay una sesión', () => {
    render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={[ENTRENAMIENTO]} />)

    expect(screen.getByText('1 sesión')).toBeInTheDocument()
  })

  it('muestra el badge de tipo correspondiente por fila', () => {
    render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={[ENTRENAMIENTO, PARTIDO, CANCELADO]} />)

    expect(screen.getByText('Entrenamiento')).toBeInTheDocument()
    expect(screen.getByText('Partido')).toBeInTheDocument()
    expect(screen.getByText('Cancelado')).toBeInTheDocument()
  })

  it('enlaza al cuadrante completo', () => {
    render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={[ENTRENAMIENTO]} />)

    expect(screen.getByRole('link', { name: /ver todo el cuadrante de hoy/i })).toHaveAttribute('href', '/admin/cuadrante')
  })

  it('un partido finalizado muestra el marcador y el badge "Finalizado" en vez del lugar (issue #615)', () => {
    render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={[PARTIDO_FINALIZADO]} />)

    expect(screen.getByText('3 - 1')).toHaveClass('text-club')
    expect(screen.getByText('25-20 / 17-25')).toBeInTheDocument()
    expect(screen.getByText('Finalizado')).toBeInTheDocument()
    expect(screen.queryByText('Partido')).not.toBeInTheDocument()
    expect(screen.queryByText('Príncipe de Asturias')).not.toBeInTheDocument()
  })

  it('un partido perdido muestra el marcador en rojo', () => {
    const perdido = { ...PARTIDO_FINALIZADO, partido: datosPartido({ estado: 'finalizado', setsFavor: 1, setsContra: 3 }) }
    render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={[perdido]} />)

    expect(screen.getByText('1 - 3')).toHaveClass('text-danger')
  })

  it('un partido finalizado sin marcador muestra "—"', () => {
    const sinMarcador = { ...PARTIDO_FINALIZADO, partido: datosPartido({ estado: 'finalizado' }) }
    render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={[sinMarcador]} />)

    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.getByText('Finalizado')).toBeInTheDocument()
  })

  it('al pulsar un partido finalizado abre el detalle del partido jugado', () => {
    render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={[PARTIDO_FINALIZADO]} />)

    fireEvent.click(screen.getByRole('button', { name: /Cadete Negro · Partido vs Leganés/ }))

    expect(screen.getByText('Información del partido')).toBeInTheDocument()
    expect(screen.getByText('Cadete Negro vs Leganés')).toBeInTheDocument()
    expect(screen.queryByText('Ver en Google Maps')).not.toBeInTheDocument()
  })

  it('al pulsar un partido no finalizado abre el detalle de próximo partido sin "¿Asistirás?"', () => {
    render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={[PARTIDO]} />)

    fireEvent.click(screen.getByRole('button', { name: /Cadete Negro · Partido vs Leganés/ }))

    expect(screen.getByText('Información del partido')).toBeInTheDocument()
    expect(screen.getByText('Ver en Google Maps')).toBeInTheDocument()
    expect(screen.queryByText('¿Asistirás?')).not.toBeInTheDocument()
  })

  it('los entrenamientos y los partidos cancelados no son pulsables', () => {
    render(
      <BloqueHoyEnElClub
        fechaLarga="Lunes, 22 de septiembre"
        hrefCuadrante="/admin/cuadrante"
        entradas={[ENTRENAMIENTO, CANCELADO, PARTIDO_CANCELADO]}
      />
    )

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('sin entradas, muestra el EmptyState en vez de una lista vacía', () => {
    render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={[]} />)

    expect(screen.getByText('Sin actividad hoy')).toBeInTheDocument()
    expect(screen.getByText('0 sesiones')).toBeInTheDocument()
  })
})

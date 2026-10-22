import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import BloqueHoyEnElClub from '@/components/resumen/BloqueHoyEnElClub'
import { actualizarResultadoPartidoAction } from '@/app/admin/temporadas/competicionesSincronizacionActions'
import type { AgendaHoyEntrada } from '@/lib/resumen/obtenerAgendaHoy'
import { construirFechaHoraDeHoy, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

const refresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
}))

vi.mock('@/app/admin/temporadas/competicionesSincronizacionActions', () => ({
  actualizarResultadoPartidoAction: vi.fn(),
}))

beforeEach(() => {
  vi.mocked(actualizarResultadoPartidoAction).mockReset()
  refresh.mockReset()
})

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
    convocatoria: null,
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

/** Issue #620: ya empezado (a las 00:00 de hoy, para que siga siendo de hoy a cualquier hora que corra el test), confirmado y de competición sincronizada. */
const PARTIDO_EN_JUEGO: AgendaHoyEntrada = {
  ...PARTIDO,
  id: '6',
  partido: datosPartido({ id: 'partido-en-juego', fechaHora: construirFechaHoraDeHoy(zona, '00:00') }),
  resultadoSincronizable: true,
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

  describe('actualizar resultado (issue #620)', () => {
    function renderizar(entradas: AgendaHoyEntrada[]) {
      render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={entradas} />)
    }

    it('un partido ya empezado y sincronizable muestra el icono de actualizar', () => {
      renderizar([PARTIDO_EN_JUEGO])
      expect(screen.getByRole('button', { name: 'Actualizar resultado' })).toBeInTheDocument()
    })

    it.each([
      ['no sincronizable', { ...PARTIDO_EN_JUEGO, resultadoSincronizable: false }],
      ['sin dato de sincronizable', { ...PARTIDO_EN_JUEGO, resultadoSincronizable: undefined }],
      [
        'aún no empezado',
        { ...PARTIDO_EN_JUEGO, partido: datosPartido({ fechaHora: new Date(Date.now() + 60 * 60 * 1000).toISOString() }) },
      ],
      ['finalizado', { ...PARTIDO_EN_JUEGO, partido: datosPartido({ estado: 'finalizado', fechaHora: '2020-01-01T10:00:00Z' }) }],
      [
        'cancelado',
        { ...PARTIDO_CANCELADO, resultadoSincronizable: true, partido: datosPartido({ estado: 'cancelado', fechaHora: '2020-01-01T10:00:00Z' }) },
      ],
    ])('un partido %s no muestra el icono', (_caso, entrada) => {
      renderizar([entrada as AgendaHoyEntrada])
      expect(screen.queryByRole('button', { name: 'Actualizar resultado' })).not.toBeInTheDocument()
    })

    it('al pulsar el icono actualiza ese partido y refresca, sin abrir el detalle', async () => {
      vi.mocked(actualizarResultadoPartidoAction).mockResolvedValue({ ok: true })
      renderizar([PARTIDO_EN_JUEGO])

      fireEvent.click(screen.getByRole('button', { name: 'Actualizar resultado' }))

      expect(actualizarResultadoPartidoAction).toHaveBeenCalledWith('partido-en-juego')
      await waitFor(() => expect(refresh).toHaveBeenCalled())
      expect(screen.queryByText('Información del partido')).not.toBeInTheDocument()
    })

    it('si falla, muestra el error en el bloque', async () => {
      vi.mocked(actualizarResultadoPartidoAction).mockResolvedValue({ ok: false, error: 'Espera unos minutos' })
      renderizar([PARTIDO_EN_JUEGO])

      fireEvent.click(screen.getByRole('button', { name: 'Actualizar resultado' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('Espera unos minutos')
      expect(refresh).not.toHaveBeenCalled()
      expect(screen.queryByRole('link', { name: 'Ir a la temporada' })).not.toBeInTheDocument()
    })

    // Feature #751: si faltan los datos del club del organizador, enlaza a la temporada.
    it('si faltan los datos del organizador, el error enlaza a la temporada', async () => {
      vi.mocked(actualizarResultadoPartidoAction).mockResolvedValue({
        ok: false,
        error: 'FMVB no está habilitado como organizador de la temporada 2026/2027',
        enlace: '/admin/temporadas/t1',
      })
      renderizar([PARTIDO_EN_JUEGO])

      fireEvent.click(screen.getByRole('button', { name: 'Actualizar resultado' }))

      const alerta = await screen.findByRole('alert')
      expect(alerta).toHaveTextContent('FMVB no está habilitado')
      expect(within(alerta).getByRole('link', { name: 'Ir a la temporada' })).toHaveAttribute('href', '/admin/temporadas/t1')
    })

    it('el resto de la fila sigue abriendo el detalle del partido', () => {
      renderizar([PARTIDO_EN_JUEGO])

      fireEvent.click(screen.getByRole('button', { name: /Cadete Negro · Partido vs Leganés/ }))

      expect(screen.getByText('Información del partido')).toBeInTheDocument()
      expect(actualizarResultadoPartidoAction).not.toHaveBeenCalled()
    })
  })
})

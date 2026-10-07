import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import BloqueHoyEntrenador, { type EntradaHoyEntrenador } from '@/components/entrenador/BloqueHoyEntrenador'
import StatusBadge from '@/components/ui/StatusBadge'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { reasignarPartido } from '@/app/entrenador/partido/[id]/actions'
import { crearSolicitud } from '@/lib/operaciones/crearSolicitud'

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: routerRefresh }),
}))

vi.mock('@/app/entrenador/partido/[id]/actions', () => ({
  reasignarPartido: vi.fn(),
}))

vi.mock('@/lib/operaciones/crearSolicitud', () => ({
  crearSolicitud: vi.fn(),
}))

const ENTRENAMIENTO: EntradaHoyEntrenador = {
  id: '1',
  href: '/entrenador/sesion/1',
  tipoEtiqueta: 'Entrenamiento',
  horaInicio: '16:00',
  horaFin: '17:30',
  equipoNombre: 'Infantil A',
  pabellonNombre: 'Kike Blas',
  canchaNombre: 'Pista 1',
  entrenadorEtiqueta: 'Entrenador: Roberto Martín',
  estadoBadge: <StatusBadge label="Pendiente" tono="advertencia" solido />,
  colorBorde: 'border-l-competicion',
}

const PARTIDO_CANCELADO: EntradaHoyEntrenador = {
  id: '2',
  tipoEtiqueta: 'Partido',
  horaInicio: '19:30',
  horaFin: '21:00',
  equipoNombre: 'Cadete Negro vs Leganés',
  pabellonNombre: 'Príncipe de Asturias',
  canchaNombre: null,
  entrenadorEtiqueta: 'Jornada 5 · Liga',
  estadoBadge: <StatusBadge label="Cancelado" tono="error" solido />,
  colorBorde: 'border-l-danger',
  cancelada: true,
  motivoCancelacion: 'Pabellón cerrado',
}

describe('BloqueHoyEntrenador', () => {
  it('muestra el título, el total de eventos y cada fila con su hora, equipo, tipo y ubicación', () => {
    render(<BloqueHoyEntrenador entradas={[ENTRENAMIENTO]} />)

    expect(screen.getByText('Entrenamientos y partidos de hoy')).toBeInTheDocument()
    expect(screen.getByText('1 evento')).toBeInTheDocument()
    expect(screen.getByText('16:00')).toBeInTheDocument()
    expect(screen.getByText((_, el) => el?.textContent === 'Infantil A · Entrenamiento')).toBeInTheDocument()
    expect(screen.getByText('Kike Blas · Pista 1')).toBeInTheDocument()
  })

  it('en plural cuando hay más de un evento', () => {
    render(<BloqueHoyEntrenador entradas={[ENTRENAMIENTO, PARTIDO_CANCELADO]} />)

    expect(screen.getByText('2 eventos')).toBeInTheDocument()
  })

  it('conserva la etiqueta de entrenador y sus pastillas de reasignación existentes', () => {
    const conReasignacion: EntradaHoyEntrenador = {
      ...ENTRENAMIENTO,
      contenidoExtra: <p>Sustituyes a Marcos Díaz</p>,
    }
    render(<BloqueHoyEntrenador entradas={[conReasignacion]} />)

    expect(screen.getByText('Entrenador: Roberto Martín')).toBeInTheDocument()
    expect(screen.getByText('Sustituyes a Marcos Díaz')).toBeInTheDocument()
  })

  it('una fila cancelada muestra el motivo, no navega y no ofrece "Abrir sesión"', () => {
    render(<BloqueHoyEntrenador entradas={[PARTIDO_CANCELADO]} />)

    expect(screen.getByText('Cancelado — Motivo: Pabellón cerrado')).toBeInTheDocument()
    expect(screen.queryByText('Abrir sesión')).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('una fila no cancelada con href ofrece el botón "Abrir sesión" y navega', () => {
    render(<BloqueHoyEntrenador entradas={[ENTRENAMIENTO]} />)

    expect(screen.getByText('Abrir sesión')).toBeInTheDocument()
    expect(screen.getByRole('link')).toHaveAttribute('href', '/entrenador/sesion/1')
  })

  it('sin entradas, muestra el EmptyState en vez de una lista vacía', () => {
    render(<BloqueHoyEntrenador entradas={[]} />)

    expect(screen.getByText('Sin actividad hoy')).toBeInTheDocument()
    expect(screen.getByText('0 eventos')).toBeInTheDocument()
  })

  describe('partido visitante (feature #599)', () => {
    function datosPartido(extra: Partial<PartidoCalendarioDeportista> = {}): PartidoCalendarioDeportista {
      return {
        id: 'partido-1',
        eventoId: 'evento-1',
        rival: 'Leganés',
        esLocal: false,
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
        lugar: 'Pabellón Europa',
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
        ...extra,
      }
    }

    function entradaVisitante(partido: PartidoCalendarioDeportista, extra: Partial<EntradaHoyEntrenador> = {}): EntradaHoyEntrenador {
      return {
        id: `partido-${partido.id}`,
        href: `/entrenador/partido/${partido.id}`,
        tipoEtiqueta: 'Partido',
        horaInicio: '19:30',
        horaFin: '19:30',
        equipoNombre: 'Cadete Negro vs Leganés',
        pabellonNombre: null,
        canchaNombre: 'Pabellón Europa',
        entrenadorEtiqueta: 'Partido',
        estadoBadge: <StatusBadge label={partido.estado} tono="neutral" solido />,
        colorBorde: 'border-l-competicion',
        partidoVisitante: partido,
        ...extra,
      }
    }

    const cargarConvocatoria = vi.fn(async () => ({ generada: false, deportistas: [], otrosEquipos: [] }))
    const guardarConvocatoria = vi.fn(async () => ({ ok: true as const }))

    it('ofrece "Ver" en vez de "Abrir sesión" y no navega a la pantalla del partido', () => {
      render(<BloqueHoyEntrenador entradas={[entradaVisitante(datosPartido())]} />)

      expect(screen.getByText('Ver')).toBeInTheDocument()
      expect(screen.queryByText('Abrir sesión')).not.toBeInTheDocument()
      expect(screen.queryByRole('link')).not.toBeInTheDocument()
    })

    it('no finalizado: abre el detalle de próximo partido sin "¿Asistirás?" y con la convocatoria', async () => {
      render(
        <BloqueHoyEntrenador
          entradas={[entradaVisitante(datosPartido(), { conConvocatoria: true })]}
          onCargarConvocatoria={cargarConvocatoria}
          onGuardarConvocatoria={guardarConvocatoria}
        />
      )

      fireEvent.click(screen.getByRole('button', { name: /Ver/ }))

      expect(screen.getByText('Información del partido')).toBeInTheDocument()
      expect(screen.queryByText('¿Asistirás?')).not.toBeInTheDocument()
      expect(screen.getByText('Convocatoria')).toBeInTheDocument()
      await waitFor(() => expect(cargarConvocatoria).toHaveBeenCalledWith('partido-1'))
    })

    it('no finalizado de un equipo que no entrena (reasignado): detalle sin convocatoria', () => {
      render(
        <BloqueHoyEntrenador
          entradas={[entradaVisitante(datosPartido(), { conConvocatoria: false })]}
          onCargarConvocatoria={cargarConvocatoria}
          onGuardarConvocatoria={guardarConvocatoria}
        />
      )

      fireEvent.click(screen.getByRole('button', { name: /Ver/ }))

      expect(screen.getByText('Información del partido')).toBeInTheDocument()
      expect(screen.queryByText('Convocatoria')).not.toBeInTheDocument()
    })

    it('finalizado: el marcador sustituye al lugar en la fila', () => {
      const partido = datosPartido({ estado: 'finalizado', setsFavor: 3, setsContra: 1, detalleSets: [{ favor: 25, contra: 20 }, { favor: 17, contra: 25 }] })
      render(<BloqueHoyEntrenador entradas={[entradaVisitante(partido)]} />)

      expect(screen.getByText('3 - 1')).toHaveClass('text-club')
      expect(screen.getByText('25-20 / 17-25')).toBeInTheDocument()
      expect(screen.queryByText('Pabellón Europa')).not.toBeInTheDocument()
    })

    it('finalizado sin marcador muestra "—"', () => {
      render(<BloqueHoyEntrenador entradas={[entradaVisitante(datosPartido({ estado: 'finalizado' }))]} />)

      expect(screen.getByText('—')).toBeInTheDocument()
    })

    it('finalizado: abre el detalle del partido jugado, sin convocatoria', () => {
      const partido = datosPartido({ estado: 'finalizado', setsFavor: 1, setsContra: 3 })
      render(
        <BloqueHoyEntrenador
          entradas={[entradaVisitante(partido, { conConvocatoria: true })]}
          onCargarConvocatoria={cargarConvocatoria}
          onGuardarConvocatoria={guardarConvocatoria}
        />
      )

      fireEvent.click(screen.getByRole('button', { name: /Ver/ }))

      expect(screen.getByText('Información del partido')).toBeInTheDocument()
      expect(screen.queryByText('Convocatoria')).not.toBeInTheDocument()
    })

    const ENTRENADORES = [
      { id: 'u-principal', nombre: 'Ana Principal' },
      { id: 'u-tercero', nombre: 'Tomás Tercero' },
    ]
    const REASIGNACION = { entrenadorAsignadoId: 'u-principal', entrenadorRealId: null }

    it('no finalizado: el detalle lleva Reasignar, Aplazamiento e Incidencia', () => {
      render(<BloqueHoyEntrenador entradas={[entradaVisitante(datosPartido(), { reasignacion: REASIGNACION })]} entrenadores={ENTRENADORES} />)

      fireEvent.click(screen.getByRole('button', { name: /Ver/ }))

      expect(screen.getByRole('button', { name: /Reasignar/ })).toBeEnabled()
      expect(screen.getByRole('button', { name: /Aplazamiento/ })).toBeEnabled()
      expect(screen.getByRole('link', { name: /Incidencia/ })).toHaveAttribute('href', '/entrenador/incidencia/nueva?partidoId=partido-1')
    })

    it('reasignar desde el detalle llama a reasignarPartido y refresca Hoy', async () => {
      vi.mocked(reasignarPartido).mockReset().mockResolvedValue({ ok: true })
      routerRefresh.mockReset()
      render(<BloqueHoyEntrenador entradas={[entradaVisitante(datosPartido(), { reasignacion: REASIGNACION })]} entrenadores={ENTRENADORES} />)

      fireEvent.click(screen.getByRole('button', { name: /Ver/ }))
      fireEvent.click(screen.getByRole('button', { name: /Reasignar/ }))
      fireEvent.change(screen.getByRole('combobox'), { target: { value: 'u-tercero' } })
      fireEvent.click(screen.getByRole('button', { name: 'OK' }))

      await waitFor(() => expect(reasignarPartido).toHaveBeenCalledWith('partido-1', 'u-tercero'))
      await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    })

    it('reasignado: ofrece "Deshacer reasignación"', async () => {
      vi.mocked(reasignarPartido).mockReset().mockResolvedValue({ ok: true })
      render(
        <BloqueHoyEntrenador
          entradas={[entradaVisitante(datosPartido(), { reasignacion: { entrenadorAsignadoId: 'u-principal', entrenadorRealId: 'u-tercero' } })]}
          entrenadores={ENTRENADORES}
        />
      )

      fireEvent.click(screen.getByRole('button', { name: /Ver/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Deshacer reasignación' }))

      await waitFor(() => expect(reasignarPartido).toHaveBeenCalledWith('partido-1', null))
    })

    it('solicitar aplazamiento desde el detalle refresca Hoy', async () => {
      vi.mocked(crearSolicitud).mockReset().mockResolvedValue({ ok: true })
      routerRefresh.mockReset()
      render(<BloqueHoyEntrenador entradas={[entradaVisitante(datosPartido(), { reasignacion: REASIGNACION })]} entrenadores={ENTRENADORES} />)

      fireEvent.click(screen.getByRole('button', { name: /Ver/ }))
      fireEvent.click(screen.getByRole('button', { name: /Aplazamiento/ }))
      fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Coincide con un torneo' } })
      fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }))

      await waitFor(() => expect(crearSolicitud).toHaveBeenCalledWith('Coincide con un torneo', 'partido-1'))
      await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    })

    it('finalizado: el detalle no lleva las acciones', () => {
      render(<BloqueHoyEntrenador entradas={[entradaVisitante(datosPartido({ estado: 'finalizado' }))]} entrenadores={ENTRENADORES} />)

      fireEvent.click(screen.getByRole('button', { name: /Ver/ }))

      expect(screen.queryByRole('button', { name: /Reasignar/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('link', { name: /Incidencia/ })).not.toBeInTheDocument()
    })

    it('cancelado: ni "Ver" ni pulsable', () => {
      render(<BloqueHoyEntrenador entradas={[entradaVisitante(datosPartido({ estado: 'cancelado' }), { href: undefined, cancelada: true })]} />)

      expect(screen.queryByText('Ver')).not.toBeInTheDocument()
      expect(screen.queryByRole('button')).not.toBeInTheDocument()
    })
  })
})

import { describe, it, expect, vi } from 'vitest'
import { mensajeDeConfirmacion, responderConfirmacion } from '../setup/confirmacion'
import { render, screen, fireEvent } from '@testing-library/react'
import DetalleCalendarioPartidosModal from '@/components/deportista/DetalleCalendarioPartidosModal'
import DetalleMiEquipoModal from '@/components/deportista/DetalleMiEquipoModal'
import DetalleProximoEntrenamientoModal from '@/components/deportista/DetalleProximoEntrenamientoModal'
import DetalleDiaSemanaModal from '@/components/ui/DetalleDiaSemanaModal'
import AsistenciaEquipoEntrenador from '@/components/entrenador/AsistenciaEquipoEntrenador'
import MisEquiposEntrenador from '@/components/entrenador/MisEquiposEntrenador'
import MensajeEntrenadorEditable from '@/components/entrenador/MensajeEntrenadorEditable'
import type { MiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'
import type { ProximoEntrenamientoDeportista } from '@/lib/deportista/obtenerProximoEntrenamientoDeportista'
import type { EquipoConDetalleEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
import type { ResumenAsistenciaEntrenador } from '@/lib/entrenador/obtenerResumenAsistenciaEntrenador'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

// Feature #782 (tanda 1): la `X` de esquina cierra los detalles de Deportista,
// Familia y Entrenador por el mismo camino que Escape o el fondo.
function pulsarX() {
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
}

const EQUIPO_DETALLE: MiEquipoDeportista = {
  id: 'eq1',
  nombre: 'Cadete Negro',
  categoria: 'cadete',
  genero: 'femenino',
  tipoLiga: 'federado',
  grupo: 'Grupo A',
  escudoUrl: null,
  jugadores: [],
  cuerpoTecnico: [],
}

const ENTRENAMIENTO: ProximoEntrenamientoDeportista = {
  fecha: '2026-10-07',
  horaInicio: '18:00',
  horaFin: '19:30',
  equipoId: 'eq1',
  equipoNombre: 'Infantil Verde',
  pabellonId: null,
  pabellonNombre: null,
  pabellonDireccion: null,
  canchaNombre: null,
  esPuntual: false,
  eventoId: 'ev1',
  horarioPlanificadoId: null,
  respuestaActual: null,
}

function equipo(id: string, nombre: string): EquipoConDetalleEntrenador {
  return { id, nombre, categoria: 'cadete', genero: 'femenino', tipoLiga: 'federado', grupo: 'Grupo A', escudoUrl: null, deportistasActivos: 12 }
}

const EQUIPOS = [equipo('e1', 'Infantil A'), equipo('e2', 'Juvenil Verde')]

const RESUMEN: ResumenAsistenciaEntrenador = {
  confirmadas: 11,
  noAsisten: 1,
  pendientes: 0,
  eventos: [
    {
      eventoId: 'ev1',
      tipo: 'entrenamiento',
      fechaHora: '2026-09-30T16:00:00+02:00',
      equipoId: 'e1',
      equipoNombre: 'Infantil A',
      confirmados: 11,
      noAsisten: 1,
      pendientes: 0,
      totalRoster: 12,
    },
  ],
}

describe('Tanda 1 de la X de cerrar (#782)', () => {
  it('DetalleCalendarioPartidosModal', () => {
    const onCerrar = vi.fn()
    render(<DetalleCalendarioPartidosModal partidos={[]} onCerrar={onCerrar} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('DetalleMiEquipoModal', () => {
    const onCerrar = vi.fn()
    render(<DetalleMiEquipoModal equipo={EQUIPO_DETALLE} onCerrar={onCerrar} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('DetalleProximoEntrenamientoModal', () => {
    const onCerrar = vi.fn()
    render(<DetalleProximoEntrenamientoModal entrenamiento={ENTRENAMIENTO} onCerrar={onCerrar} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('DetalleProximoEntrenamientoModal: la X pide el mismo aviso de cambios sin guardar que el fondo', async () => {
    const onCerrar = vi.fn()
    render(<DetalleProximoEntrenamientoModal entrenamiento={ENTRENAMIENTO} estadoInicial="rechazado" onCerrar={onCerrar} />)
    pulsarX()
    await mensajeDeConfirmacion()
    await responderConfirmacion(false)
    expect(onCerrar).not.toHaveBeenCalled()
  })

  it('DetalleDiaSemanaModal', () => {
    const onCerrar = vi.fn()
    render(<DetalleDiaSemanaModal dia={{ fecha: '2026-09-22', esHoy: false, eventos: [] }} onCerrar={onCerrar} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('AsistenciaEquipoEntrenador', async () => {
    render(
      <AsistenciaEquipoEntrenador
        resumen={RESUMEN}
        equipos={EQUIPOS}
        equipoSeleccionadoId={null}
        onSeleccionar={vi.fn()}
        onCargarAsistenciaEvento={vi.fn(async () => [])}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Infantil A a las 16:00/ }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('MisEquiposEntrenador (lista "Ver todos")', () => {
    render(<MisEquiposEntrenador equipos={EQUIPOS} equipoSeleccionadoId={null} onSeleccionar={vi.fn()} onCargarDetalle={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Ver todos/ }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('MensajeEntrenadorEditable (editor)', () => {
    render(<MensajeEntrenadorEditable equipos={EQUIPOS} comunicados={[]} onGuardar={vi.fn(async () => ({ ok: true as const, id: 'x' }))} />)
    fireEvent.click(screen.getByRole('button', { name: /Nuevo mensaje/ }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

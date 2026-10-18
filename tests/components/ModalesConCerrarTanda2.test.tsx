import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ComponentProps } from 'react'
import AccionesPartidoEntrenador from '@/components/entrenador/AccionesPartidoEntrenador'
import PantallaSesion from '@/app/entrenador/sesion/[id]/PantallaSesion'
import BotonCancelarCuadrante from '@/app/entrenador/cuadrante/BotonCancelarCuadrante'
import BotonDeshacerCuadrante from '@/app/entrenador/cuadrante/BotonDeshacerCuadrante'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))
vi.mock('@/app/entrenador/cuadrante/actions', () => ({
  cancelarCuadrante: vi.fn(),
  deshacerCancelacionCuadrante: vi.fn(),
}))
vi.mock('@/app/entrenador/partido/[id]/actions', () => ({
  reasignarPartido: vi.fn(),
}))
vi.mock('@/lib/operaciones/crearSolicitud', () => ({
  crearSolicitud: vi.fn(),
}))
vi.mock('@/app/entrenador/sesion/[id]/actions', () => ({
  actualizarBalonesRecibidos: vi.fn(),
  actualizarBalonesPerdidos: vi.fn(),
  reasignarSesion: vi.fn(),
  cancelarEntrenamientoSesion: vi.fn(),
  deshacerCancelacionSesion: vi.fn(),
  finalizarSesion: vi.fn(),
}))

// Feature #782 (tanda 2): la `X` de esquina cierra los diálogos de acciones del
// Entrenador igual que su botón «Volver».
function pulsarX() {
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
}

const CONTEXTO = {
  equipoNombre: 'Alevín A',
  pabellonNombre: 'Benlliure',
  canchaNombre: 'Pista 1',
  fechaHora: '2026-09-05T18:00:00+02:00',
  duracionMinutos: 90,
}

const ENTRENADORES = [
  { id: 'ent-1', nombre: 'Marta Ruiz' },
  { id: 'ent-2', nombre: 'Luis Gil' },
]

function sesion(overrides: Record<string, unknown> = {}) {
  return {
    id: 's1',
    fecha_hora: '2026-09-06T18:00:00+02:00',
    duracion_minutos: 90,
    balones_recibidos: null,
    balones_perdidos: 0,
    estado: 'pendiente',
    tipo_balon: 'v4000',
    motivo_cancelacion: null,
    entrenador_asignado_id: 'ent-1',
    entrenador_real_id: 'ent-1',
    horario_planificado_id: 'hor-1',
    sesion_pareja_id: null,
    nota_horario_real: null,
    conflicto_aviso: null,
    comentario_cierre_automatico: null,
    equipos: { nombre: 'Alevín A', tipo_liga: 'federado' },
    canchas: { nombre: 'Pista 1', pabellones: { nombre: 'Benlliure' } },
    entrenador_real: null,
    entrenador_asignado: { nombre: 'Marta Ruiz' },
    ...overrides,
  }
}

function renderSesion(overrides: Record<string, unknown> = {}, huecoLibre = false) {
  render(
    <PantallaSesion
      sesion={sesion(overrides) as ComponentProps<typeof PantallaSesion>['sesion']}
      entrenadores={ENTRENADORES}
      usuarioId="ent-1"
      puedeCancelar
      huecoLibre={huecoLibre}
    />
  )
}

function renderAcciones() {
  render(
    <AccionesPartidoEntrenador
      partidoId="p1"
      estado="confirmado"
      entrenadorAsignadoId="ent-1"
      entrenadorRealId={null}
      entrenadores={ENTRENADORES}
      onReasignado={vi.fn()}
      onAplazamientoSolicitado={vi.fn()}
    />
  )
}

describe('Tanda 2 de la X de cerrar (#782)', () => {
  it('AccionesPartidoEntrenador: Reasignar partido', () => {
    renderAcciones()
    fireEvent.click(screen.getByRole('button', { name: /Reasignar/ }))
    expect(screen.getByRole('dialog', { name: 'Reasignar partido' })).toBeInTheDocument()
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('AccionesPartidoEntrenador: Solicitar aplazamiento', () => {
    renderAcciones()
    fireEvent.click(screen.getByRole('button', { name: /Aplazamiento/ }))
    expect(screen.getByRole('dialog', { name: 'Solicitar aplazamiento' })).toBeInTheDocument()
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('PantallaSesion: Reasignar entrenamiento', () => {
    renderSesion()
    fireEvent.click(screen.getByRole('button', { name: /Reasignar/ }))
    expect(screen.getByRole('dialog', { name: 'Reasignar entrenamiento' })).toBeInTheDocument()
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('PantallaSesion: Cancelar entrenamiento', () => {
    renderSesion()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar entrenamiento' }))
    expect(screen.getByRole('dialog', { name: 'Cancelar entrenamiento' })).toBeInTheDocument()
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('PantallaSesion: Deshacer cancelación', () => {
    renderSesion({ estado: 'cancelada', motivo_cancelacion: 'faltan_jugadores' }, true)
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer cancelación' }))
    expect(screen.getByRole('dialog', { name: 'Deshacer cancelación' })).toBeInTheDocument()
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('BotonCancelarCuadrante', () => {
    render(<BotonCancelarCuadrante objetivo={{ modo: 'sesion', sesionId: 's1' }} contexto={CONTEXTO} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('BotonDeshacerCuadrante', () => {
    render(<BotonDeshacerCuadrante objetivo={{ modo: 'sesion', sesionId: 's1' }} contexto={CONTEXTO} />)
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

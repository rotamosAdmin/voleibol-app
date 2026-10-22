import { describe, it, expect, vi } from 'vitest'
import type { ComponentProps } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import ModalPartido from '@/components/partidos/ModalPartido'
import NuevoPartido from '@/components/partidos/NuevoPartido'
import ModalElegirEquipos from '@/components/webPublica/ModalElegirEquipos'
import ModalOperacion from '@/app/admin/operaciones/ModalOperacion'
import OperacionesExplorer, { type OperacionRow } from '@/app/admin/operaciones/OperacionesExplorer'
import type { PartidoEditable, EquipoOpcion } from '@/lib/partidos/gestionPartidos'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))
vi.mock('@/app/admin/temporadas/partidosActions', () => ({
  actualizarPartido: vi.fn(),
  comprobarConflictoHorarioPartido: vi.fn(),
  cambiarEstadoPartido: vi.fn(),
}))
vi.mock('@/app/admin/operaciones/actions', () => ({
  reasignarOperacion: vi.fn(),
  obtenerHistorialOperacion: vi.fn(async () => []),
  obtenerUrlFotoIncidencia: vi.fn(),
  actualizarEstadoIncidencia: vi.fn(),
  actualizarEstadoOperacion: vi.fn(),
  generarContrasenaTemporalDesdeSolicitud: vi.fn(),
  resolverOperacionesEnMasa: vi.fn(),
  eliminarOperacionesEnMasa: vi.fn(),
  guardarConfiguracionAlertas: vi.fn(),
}))
vi.mock('@/app/admin/personas/actions', () => ({}))
vi.mock('@/app/admin/operaciones/ModalNuevaTarea', () => ({ default: () => <p>modal-nueva-tarea</p> }))

// Feature #782 (tanda 3): la `X` de esquina cierra Partidos, la web pública y
// Operaciones por el mismo camino que Escape o el fondo.
function pulsarX() {
  // La `X` es lo primero del panel; el propio modal puede tener además un «Cerrar» (ModalPartido).
  fireEvent.click(screen.getAllByRole('button', { name: 'Cerrar' })[0])
}

const EQUIPO: EquipoOpcion = { id: 'equipo-1', nombre: 'Infantil A', entrenadorPrincipalId: null }
const PABELLON = { id: 'pab-1', nombre: 'Benlliure', canchas: [{ id: 'cancha-1', nombre: 'Pista 1' }] }
const ACCIONES = {
  crear: vi.fn(),
  actualizar: vi.fn(),
  cambiarEstado: vi.fn(),
  comprobarConflicto: vi.fn(),
  guardarResultado: vi.fn(),
  quitarResultado: vi.fn(),
}

const PARTIDO: PartidoEditable = {
  id: 'partido-1',
  equipoId: EQUIPO.id,
  rival: 'Club Rival',
  fechaHora: '2099-06-15T18:00:00+02:00',
  fechaPorConfirmar: false,
  esLocal: true,
  ocupacion: { pabellonId: 'pab-1', canchaIds: null },
  lugar: null,
  direccion: null,
  jornada: null,
  competicion: null,
  entrenadorId: null,
  estado: 'confirmado',
  setsFavor: null,
  setsContra: null,
  detalleSets: null,
  setsPorPartido: null,
  resultadoManual: false,
  sincronizado: false,
}

const OPERACION: ComponentProps<typeof ModalOperacion>['operacion'] = {
  id: 'operacion-1',
  tipo: 'incidencia',
  estado: 'abierta',
  prioridad: null,
  areaResponsable: 'Administración',
  responsableId: null,
  responsableNombre: null,
  creadorNombre: 'Ana Ruiz',
  fechaHora: '2026-09-05T18:00:00+02:00',
  descripcion: 'Falta una red',
  contexto: 'Alevín A · Benlliure · Pista 1',
  resueltaEn: null,
  resueltaPorNombre: null,
  incidenciaSubtipo: 'poste',
  tieneFoto: false,
  fotoError: null,
}

const ALERTA: OperacionRow = { ...OPERACION, id: 'op-1', tipo: 'alerta', areaResponsable: 'Dirección Técnica', incidenciaSubtipo: null }

describe('Tanda 3 de la X de cerrar (#782)', () => {
  it('ModalPartido', () => {
    const onCerrar = vi.fn()
    render(
      <ModalPartido partido={PARTIDO} acciones={ACCIONES} equipos={[EQUIPO]} entrenadores={[]} pabellones={[PABELLON]} onCerrar={onCerrar} onGuardado={vi.fn()} />
    )
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('NuevoPartido', () => {
    render(<NuevoPartido acciones={ACCIONES} opciones={{ equipos: [EQUIPO], entrenadores: [], pabellones: [] }} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Nuevo partido' }))
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('ModalElegirEquipos: cerrar sin elegir es lo mismo que pulsar fuera', () => {
    const onCerrar = vi.fn()
    const onElegir = vi.fn()
    render(<ModalElegirEquipos equipos={[EQUIPO]} actual={null} onElegir={onElegir} onCerrar={onCerrar} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
    expect(onElegir).not.toHaveBeenCalled()
  })

  it('ModalOperacion', () => {
    const onCerrar = vi.fn()
    render(<ModalOperacion operacion={OPERACION} responsablesDisponibles={[]} onCerrar={onCerrar} onGuardado={vi.fn()} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('OperacionesExplorer: Nueva tarea', () => {
    render(<OperacionesExplorer operacionesIniciales={[ALERTA]} responsablesDisponibles={[]} error={null} />)
    fireEvent.click(screen.getByRole('button', { name: /Nueva tarea/ }))
    expect(screen.getByRole('dialog', { name: /Nueva tarea/ })).toBeInTheDocument()
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('OperacionesExplorer: Criterios de alerta y Configurar alertas', () => {
    render(<OperacionesExplorer operacionesIniciales={[ALERTA]} responsablesDisponibles={[]} error={null} tipoInicial="alerta" />)

    fireEvent.click(screen.getByRole('button', { name: /Criterios de alerta/i }))
    expect(screen.getByRole('dialog', { name: 'Criterios de alerta' })).toBeInTheDocument()
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Configurar alertas/i }))
    expect(screen.getByRole('dialog', { name: 'Configurar alertas' })).toBeInTheDocument()
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

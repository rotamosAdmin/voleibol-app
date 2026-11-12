import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import HoyFamiliaCard from '@/components/familia/HoyFamiliaCard'
import type { ActividadHoyFamilia } from '@/lib/familia/obtenerHoyFamilia'
import type { ProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import type { ProximoEntrenamientoDeportista } from '@/lib/deportista/obtenerProximoEntrenamientoDeportista'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

const PARTIDO: ProximoPartidoDeportista = {
  id: 'p1',
  eventoId: 'evento-p1',
  rival: 'Leganés',
  esLocal: true,
  fechaHora: new Date().toISOString(),
  duracionMinutos: 90,
  estado: 'confirmado',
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
  respuestaActual: { estado: 'confirmado', motivo: null },
  convocatoria: null,
}

const ENTRENAMIENTO: ProximoEntrenamientoDeportista = {
  fecha: '2026-11-12',
  horaInicio: '18:00',
  horaFin: '19:30',
  equipoId: 'e1',
  equipoNombre: 'Infantil Blanco',
  pabellonId: null,
  pabellonNombre: 'Kike Blas',
  pabellonDireccion: null,
  canchaNombre: 'Cancha 1',
  esPuntual: false,
  eventoId: 'evento-e1',
  horarioPlanificadoId: null,
  respuestaActual: null,
}

const ACTIVIDADES: ActividadHoyFamilia[] = [
  { clave: 'a', tipo: 'partido', hora: '10:00', cancelado: false, deportistaNombre: 'Ane', deportistaId: 'hija-ane', partido: PARTIDO },
  { clave: 'b', tipo: 'entrenamiento', hora: '18:00', cancelado: true, deportistaNombre: 'Jon', deportistaId: 'hijo-jon', entrenamiento: ENTRENAMIENTO },
]

describe('HoyFamiliaCard', () => {
  it('sin actividades, muestra «No hay actividades hoy»', () => {
    render(<HoyFamiliaCard actividades={[]} />)
    expect(screen.getByText('No hay actividades hoy')).toBeInTheDocument()
  })

  it('lista cada actividad con su hora, su deportista y su respuesta', () => {
    render(<HoyFamiliaCard actividades={ACTIVIDADES} />)

    expect(screen.getByText('Ane')).toBeInTheDocument()
    expect(screen.getByText('Jon')).toBeInTheDocument()
    expect(screen.getByText('10:00')).toBeInTheDocument()
    expect(screen.getByText('Confirmado')).toBeInTheDocument()
    expect(screen.getByText('Cancelado')).toBeInTheDocument()
  })

  it('una cancelada no se puede abrir; las demás abren su detalle respondiendo por su deportista', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) })
    vi.stubGlobal('fetch', fetchMock)
    render(<HoyFamiliaCard actividades={ACTIVIDADES} />)

    // Solo la activa es un botón.
    expect(screen.getAllByRole('button')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: /Ane/ }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /No puedo ir/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ eventoId: 'evento-p1', deportistaId: 'hija-ane' })
  })
})

import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import ProximosPartidosEntrenador from '@/components/entrenador/ProximosPartidosEntrenador'
import ProximoPartidoCard from '@/components/deportista/ProximoPartidoCard'
import DetalleProximoPartidoModal from '@/components/deportista/DetalleProximoPartidoModal'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import type { ConvocatoriaPartido } from '@/lib/entrenador/convocatoriaPartido'

// Feature #546: convocatoria de partido (Entrenador y Deportista).

function partido(extra: Partial<PartidoCalendarioDeportista> = {}): PartidoCalendarioDeportista {
  return {
    id: 'p1',
    eventoId: 'evento-p1',
    rival: 'Leganés',
    esLocal: true,
    fechaHora: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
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

const SIN_CONVOCATORIA: ConvocatoriaPartido = {
  generada: false,
  deportistas: [
    { personaId: 'ana', nombre: 'Ana', convocada: true, respuesta: 'confirmado' },
    { personaId: 'bea', nombre: 'Bea', convocada: false, respuesta: 'rechazado' },
    { personaId: 'carla', nombre: 'Carla', convocada: false, respuesta: null },
  ],
}

describe('ConvocatoriaPartidoEntrenador (desde Próximos partidos)', () => {
  it('genera la convocatoria con las confirmadas premarcadas y guarda las marcadas', async () => {
    const onCargar = vi
      .fn()
      .mockResolvedValueOnce(SIN_CONVOCATORIA)
      .mockResolvedValueOnce({
        generada: true,
        deportistas: SIN_CONVOCATORIA.deportistas.map((d) => ({ ...d, convocada: d.personaId !== 'bea' })),
      })
    const onGuardar = vi.fn().mockResolvedValue({ ok: true })
    render(<ProximosPartidosEntrenador partidos={[partido()]} onCargarConvocatoria={onCargar} onGuardarConvocatoria={onGuardar} />)

    fireEvent.click(screen.getByText('Cadete Negro vs Leganés'))
    fireEvent.click(await screen.findByRole('button', { name: 'Generar convocatoria' }))

    expect(screen.getByRole('checkbox', { name: /Ana/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Bea/ })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Carla/ })).not.toBeChecked()

    fireEvent.click(screen.getByRole('checkbox', { name: /Carla/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(onGuardar).toHaveBeenCalledWith('p1', ['ana', 'carla']))
    expect(await screen.findByText('Convocatoria guardada.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar convocatoria' })).toBeInTheDocument()
    expect(screen.getByText('2 de 3 deportistas en convocatoria.')).toBeInTheDocument()
  })

  it('muestra el error del servidor sin cerrar la lista', async () => {
    const onCargar = vi.fn().mockResolvedValue(SIN_CONVOCATORIA)
    const onGuardar = vi.fn().mockResolvedValue({ ok: false, error: 'Solo se puede convocar en un partido próximo' })
    render(<ProximosPartidosEntrenador partidos={[partido()]} onCargarConvocatoria={onCargar} onGuardarConvocatoria={onGuardar} />)

    fireEvent.click(screen.getByText('Cadete Negro vs Leganés'))
    fireEvent.click(await screen.findByRole('button', { name: 'Generar convocatoria' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Solo se puede convocar en un partido próximo')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Ana/ })).toBeInTheDocument()
  })

  it('sin las Server Actions, el detalle no muestra la convocatoria', () => {
    render(<ProximosPartidosEntrenador partidos={[partido()]} />)

    fireEvent.click(screen.getByText('Cadete Negro vs Leganés'))

    expect(screen.queryByText('Convocatoria')).not.toBeInTheDocument()
  })
})

describe('convocatoria en la vista Deportista', () => {
  it('sin convocatoria no muestra etiqueta', () => {
    render(<ProximoPartidoCard partido={partido()} />)

    expect(screen.queryByText('En convocatoria')).not.toBeInTheDocument()
    expect(screen.queryByText('Fuera de convocatoria')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Avisar ausencia' })).toBeEnabled()
  })

  it('en convocatoria: etiqueta y asistencia habilitada', () => {
    render(<DetalleProximoPartidoModal partido={partido({ convocatoria: 'en_convocatoria' })} onCerrar={() => {}} />)

    expect(screen.getByText('En convocatoria')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sí asistiré' })).toBeEnabled()
  })

  it('fuera de convocatoria: etiqueta y asistencia deshabilitada en la tarjeta y en el detalle', () => {
    const fuera = partido({ convocatoria: 'fuera_convocatoria' })
    const { unmount } = render(<ProximoPartidoCard partido={fuera} />)

    expect(screen.getByText('Fuera de convocatoria')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Avisar ausencia' })).toBeDisabled()
    unmount()

    render(<DetalleProximoPartidoModal partido={fuera} onCerrar={() => {}} />)
    expect(screen.getByText('Fuera de convocatoria')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sí asistiré' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'No puedo ir' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
  })
})

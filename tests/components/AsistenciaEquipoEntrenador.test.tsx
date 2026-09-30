import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import AsistenciaEquipoEntrenador from '@/components/entrenador/AsistenciaEquipoEntrenador'
import type { EquipoConDetalleEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
import type { AsistenciaEventoHoy, ResumenAsistenciaEntrenador } from '@/lib/entrenador/obtenerResumenAsistenciaEntrenador'
import type { AsistenciaJugadora } from '@/lib/entrenador/obtenerAsistenciaEventoEntrenador'

function equipo(id: string, nombre: string): EquipoConDetalleEntrenador {
  return { id, nombre, categoria: 'cadete', genero: 'femenino', tipoLiga: 'federado', grupo: 'Grupo A', escudoUrl: null, deportistasActivos: 12 }
}

function evento(eventoId: string, equipoId: string, equipoNombre: string, hora: string, c: number, n: number, p: number): AsistenciaEventoHoy {
  return {
    eventoId,
    tipo: 'entrenamiento',
    fechaHora: `2026-09-30T${hora}:00+02:00`,
    equipoId,
    equipoNombre,
    confirmados: c,
    noAsisten: n,
    pendientes: p,
    totalRoster: c + n + p,
  }
}

const EQUIPOS = [equipo('e1', 'Infantil A'), equipo('e2', 'Juvenil Verde')]
const EVENTOS = [evento('ev1', 'e1', 'Infantil A', '16:00', 11, 1, 0), evento('ev2', 'e2', 'Juvenil Verde', '18:00', 10, 1, 1)]
const RESUMEN: ResumenAsistenciaEntrenador = { confirmadas: 21, noAsisten: 2, pendientes: 1, eventos: EVENTOS }

const JUGADORAS: AsistenciaJugadora[] = [
  { personaId: 'p1', nombre: 'Lucía Ruiz', estado: 'confirmado', motivo: null },
  { personaId: 'p2', nombre: 'Sara Vila', estado: 'rechazado', motivo: 'Lesión' },
  { personaId: 'p3', nombre: 'Carla Gómez', estado: 'pendiente', motivo: null },
]

function renderizar(props: Partial<Parameters<typeof AsistenciaEquipoEntrenador>[0]> = {}) {
  const onSeleccionar = vi.fn()
  const onCargarAsistenciaEvento = vi.fn(async () => JUGADORAS)
  render(
    <AsistenciaEquipoEntrenador
      resumen={RESUMEN}
      equipos={EQUIPOS}
      equipoSeleccionadoId={null}
      onSeleccionar={onSeleccionar}
      onCargarAsistenciaEvento={onCargarAsistenciaEvento}
      {...props}
    />
  )
  return { onSeleccionar, onCargarAsistenciaEvento }
}

/** Recuadro de totales que contiene el rótulo indicado (cifra + rótulo son hermanos). */
function recuadro(titulo: string): HTMLElement {
  return screen.getByText(titulo).parentElement!
}

describe('AsistenciaEquipoEntrenador', () => {
  it('con "Todos los equipos" muestra el agregado y una fila por sesión de hoy', () => {
    renderizar()

    expect(recuadro('Confirmadas')).toHaveTextContent('21')
    expect(recuadro('No asisten')).toHaveTextContent('2')
    expect(recuadro('Pendientes')).toHaveTextContent('1')
    expect(screen.getByRole('button', { name: /Infantil A a las 16:00/ })).toHaveTextContent('11/12')
    expect(screen.getByRole('button', { name: /Juvenil Verde a las 18:00/ })).toHaveTextContent('10/12')
  })

  it('con un equipo seleccionado filtra las sesiones y recalcula los totales', () => {
    renderizar({ equipoSeleccionadoId: 'e2' })

    expect(recuadro('Confirmadas')).toHaveTextContent('10')
    expect(recuadro('No asisten')).toHaveTextContent('1')
    expect(recuadro('Pendientes')).toHaveTextContent('1')
    expect(screen.queryByRole('button', { name: /Infantil A/ })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Filtrar por equipo')).toHaveValue('e2')
  })

  it('el selector cambia el filtro compartido (null = Todos los equipos)', () => {
    const { onSeleccionar } = renderizar({ equipoSeleccionadoId: 'e1' })

    fireEvent.change(screen.getByLabelText('Filtrar por equipo'), { target: { value: 'e2' } })
    expect(onSeleccionar).toHaveBeenLastCalledWith('e2')
    fireEvent.change(screen.getByLabelText('Filtrar por equipo'), { target: { value: '' } })
    expect(onSeleccionar).toHaveBeenLastCalledWith(null)
  })

  it('pulsar una sesión abre el detalle con sus jugadoras, estado y motivo de ausencia', async () => {
    const { onCargarAsistenciaEvento } = renderizar()

    fireEvent.click(screen.getByRole('button', { name: /Infantil A a las 16:00/ }))

    const dialogo = screen.getByRole('dialog')
    expect(onCargarAsistenciaEvento).toHaveBeenCalledWith('ev1')
    expect(await within(dialogo).findByText('Lucía Ruiz')).toBeInTheDocument()
    expect(within(dialogo).getByText('Confirmada')).toBeInTheDocument()
    expect(within(dialogo).getByText('No asiste')).toBeInTheDocument()
    expect(within(dialogo).getByText('Motivo: Lesión')).toBeInTheDocument()
    expect(within(dialogo).getByText('Pendiente')).toBeInTheDocument()
  })

  it('en el detalle, desplegar otra sesión carga su lista bajo demanda', async () => {
    const { onCargarAsistenciaEvento } = renderizar()
    fireEvent.click(screen.getByRole('button', { name: /Infantil A a las 16:00/ }))
    const dialogo = screen.getByRole('dialog')
    await within(dialogo).findByText('Lucía Ruiz')

    fireEvent.click(within(dialogo).getByRole('button', { name: /Juvenil Verde/, expanded: false }))

    expect(onCargarAsistenciaEvento).toHaveBeenLastCalledWith('ev2')
    expect(within(dialogo).getByRole('button', { name: /Juvenil Verde/, expanded: true })).toBeInTheDocument()
  })

  it('si la carga falla, lo avisa en vez de dejar la sesión vacía', async () => {
    renderizar({ onCargarAsistenciaEvento: vi.fn(async () => null) })

    fireEvent.click(screen.getByRole('button', { name: /Infantil A a las 16:00/ }))

    expect(await screen.findByText('No se pudo cargar la asistencia.')).toBeInTheDocument()
  })

  it('sin sesiones hoy muestra EmptyState', () => {
    renderizar({ resumen: { confirmadas: 0, noAsisten: 0, pendientes: 0, eventos: [] } })

    expect(screen.getByText('Sin sesiones hoy')).toBeInTheDocument()
  })

  it('con un único equipo no muestra selector', () => {
    renderizar({ equipos: [EQUIPOS[0]] })

    expect(screen.queryByLabelText('Filtrar por equipo')).not.toBeInTheDocument()
  })
})

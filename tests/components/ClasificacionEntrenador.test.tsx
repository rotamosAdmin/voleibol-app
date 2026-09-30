import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import ClasificacionEntrenador from '@/components/entrenador/ClasificacionEntrenador'
import type { EquipoConDetalleEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
import type { ClasificacionDeEquipo, FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import type { ResultadosDeEquipo } from '@/lib/competiciones/obtenerResultados'

function equipo(id: string, nombre: string): EquipoConDetalleEntrenador {
  return { id, nombre, categoria: 'cadete', genero: 'femenino', tipoLiga: 'federado', grupo: 'Grupo A', escudoUrl: null, deportistasActivos: 12 }
}

function fila(posicion: number, equipoNombre: string, equipoId: string | null = null): FilaClasificacion {
  return {
    equipoId,
    equipoNombre,
    posicion,
    puntos: 30 - posicion * 2,
    partidosJugados: 10,
    partidosGanados: 10 - posicion,
    partidosPerdidos: posicion,
    clubIdExterno: null,
    proveedorCode: null,
  }
}

// Ya ordenados por nombre, como los sirve `obtenerMisEquiposEntrenador`.
const EQUIPOS = [equipo('e1', 'Cadete A'), equipo('e2', 'Juvenil Verde'), equipo('e3', 'Senior B')]

const CLASIFICACIONES: ClasificacionDeEquipo[] = [
  {
    equipoId: 'e1',
    competicionId: 'c1',
    competicionEtiqueta: 'Cadete · Grupo A',
    filas: [fila(1, 'A. Sanse'), fila(2, 'Rivas'), fila(3, 'Collado Villalba Cadete', 'e1'), fila(4, 'Leganés'), fila(5, 'Torrejón'), fila(6, 'Getafe')],
  },
  {
    equipoId: 'e2',
    competicionId: 'c2',
    competicionEtiqueta: 'Juvenil · Grupo B',
    filas: [fila(1, 'Alcorcón'), fila(2, 'Collado Villalba Juvenil', 'e2')],
  },
]

const RESULTADOS: ResultadosDeEquipo[] = [
  {
    equipoId: 'e1',
    competicionId: 'c1',
    competicionEtiqueta: 'Cadete · Grupo A',
    partidos: [{ id: 'p1', rival: 'Rivas', esLocal: true, fechaHora: '2026-09-20T10:00:00+02:00', setsFavor: 3, setsContra: 1, jornada: '2' }],
  },
]

function renderizar(props: Partial<Parameters<typeof ClasificacionEntrenador>[0]> = {}) {
  const onSeleccionar = vi.fn()
  render(
    <ClasificacionEntrenador
      clasificaciones={CLASIFICACIONES}
      resultados={RESULTADOS}
      equipos={EQUIPOS}
      equipoSeleccionadoId={null}
      onSeleccionar={onSeleccionar}
      {...props}
    />
  )
  return { onSeleccionar }
}

describe('ClasificacionEntrenador', () => {
  it('con "Todos los equipos" muestra la clasificación del primer equipo por orden alfabético', () => {
    renderizar()

    expect(screen.getByRole('combobox', { name: 'Filtrar por equipo' })).toHaveValue('')
    expect(screen.getByText('Collado Villalba Cadete')).toBeInTheDocument()
    expect(screen.queryByText('Collado Villalba Juvenil')).not.toBeInTheDocument()
    // Top 5 del mockup: la 6ª fila queda para el detalle.
    expect(screen.queryByText('Getafe')).not.toBeInTheDocument()
  })

  it('con un equipo seleccionado muestra su clasificación y resalta el equipo del club', () => {
    renderizar({ equipoSeleccionadoId: 'e2' })

    const propia = screen.getByText('Collado Villalba Juvenil').closest('tr')!
    expect(propia).toHaveClass('bg-club/10')
    expect(screen.queryByText('Collado Villalba Cadete')).not.toBeInTheDocument()
  })

  it('muestra Pts, PJ, PG y PP', () => {
    renderizar()

    for (const cabecera of ['Pts', 'PJ', 'PG', 'PP']) {
      expect(screen.getByRole('columnheader', { name: cabecera })).toBeInTheDocument()
    }
  })

  it('cambiar el selector cambia el filtro compartido', () => {
    const { onSeleccionar } = renderizar()

    fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar por equipo' }), { target: { value: 'e2' } })

    expect(onSeleccionar).toHaveBeenCalledWith('e2')
  })

  it('con un único equipo no muestra selector', () => {
    renderizar({ equipos: [EQUIPOS[0]] })

    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByText('Collado Villalba Cadete')).toBeInTheDocument()
  })

  it('un equipo sin clasificación muestra "Clasificación no disponible" y sin enlace al detalle', () => {
    renderizar({ equipoSeleccionadoId: 'e3' })

    expect(screen.getByText('Clasificación no disponible')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ver clasificación completa/ })).not.toBeInTheDocument()
  })

  it('sin equipos muestra "Sin equipos asignados"', () => {
    renderizar({ equipos: [], clasificaciones: [], resultados: [] })

    expect(screen.getByText('Sin equipos asignados')).toBeInTheDocument()
  })

  it('"Ver clasificación completa" abre el detalle con todas las filas, resultados y el selector de equipo', () => {
    const { onSeleccionar } = renderizar()

    fireEvent.click(screen.getByRole('button', { name: /Ver clasificación completa/ }))

    const dialogo = screen.getByRole('dialog')
    expect(within(dialogo).getByText('Getafe')).toBeInTheDocument()

    fireEvent.change(within(dialogo).getByRole('combobox', { name: 'Filtrar por equipo' }), { target: { value: 'e2' } })
    expect(onSeleccionar).toHaveBeenCalledWith('e2')

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Resultados' }))
    expect(within(dialogo).getByText(/Rivas/)).toBeInTheDocument()
  })

  it('cambiar en el detalle a un equipo sin clasificación mantiene el detalle abierto con su vacío', () => {
    const props = { clasificaciones: CLASIFICACIONES, resultados: RESULTADOS, equipos: EQUIPOS, onSeleccionar: vi.fn() }
    const { rerender } = render(<ClasificacionEntrenador {...props} equipoSeleccionadoId={null} />)
    fireEvent.click(screen.getByRole('button', { name: /Ver clasificación completa/ }))

    rerender(<ClasificacionEntrenador {...props} equipoSeleccionadoId="e3" />)

    expect(within(screen.getByRole('dialog')).getByText('Clasificación no disponible')).toBeInTheDocument()
  })
})

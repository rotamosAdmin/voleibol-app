import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import ListaClasificaciones from '@/components/competiciones/ListaClasificaciones'
import type { ClasificacionDeEquipo, FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'

// Feature #704: pestaña Clasificación de Admin › Partidos — lista de
// equipos con casillas (selección múltiple) y una tarjeta por competición.

function fila(equipoNombre: string, posicion: number, equipoId: string | null = null): FilaClasificacion {
  return {
    equipoNombre,
    equipoId,
    posicion,
    puntos: 10 - posicion,
    partidosJugados: 6,
    partidosGanados: 6 - posicion,
    partidosPerdidos: posicion,
    clubIdExterno: null,
    proveedorCode: null,
  }
}

const SENIOR: ClasificacionDeEquipo = {
  equipoId: 'eq-senior',
  competicionId: 'comp-senior',
  competicionEtiqueta: 'Primera División',
  filas: [fila('CV Torrejón', 1), fila('CV Collado Villalba', 2, 'eq-senior'), fila('CV Las Rozas', 3), fila('CV Alcalá', 7)],
}
const CADETE: ClasificacionDeEquipo = {
  equipoId: 'eq-cadete',
  competicionId: 'comp-cadete',
  competicionEtiqueta: 'Liga Autonómica',
  filas: [fila('CV Collado Villalba', 1, 'eq-cadete')],
}
const EQUIPOS = [
  { id: 'eq-senior', nombre: 'Senior' },
  { id: 'eq-cadete', nombre: 'Cadete Masculino' },
  { id: 'eq-sin', nombre: 'Equipo sin clasificación' },
]

function titulos(): string[] {
  return screen.queryAllByRole('heading', { level: 2 }).map((t) => t.textContent ?? '')
}

function renderizar() {
  render(<ListaClasificaciones clasificaciones={[SENIOR, CADETE]} equipos={EQUIPOS} descripcionVacia="" />)
}

describe('ListaClasificaciones', () => {
  it('sin clasificaciones, muestra el EmptyState con la descripción indicada', () => {
    render(<ListaClasificaciones clasificaciones={[]} equipos={EQUIPOS} descripcionVacia="Nada que mostrar." />)

    expect(screen.getByText('Sin clasificación')).toBeInTheDocument()
    expect(screen.getByText('Nada que mostrar.')).toBeInTheDocument()
  })

  it('una casilla por equipo con clasificación, por nombre y con su competición, el primero marcado', () => {
    renderizar()

    const casillas = screen.getAllByRole('checkbox') as HTMLInputElement[]
    expect(casillas.map((c) => c.closest('label')!.textContent)).toEqual(['Cadete MasculinoLiga Autonómica', 'SeniorPrimera División'])
    expect(casillas.map((c) => c.checked)).toEqual([true, false])
    expect(titulos()).toEqual(['Cadete Masculino · Liga Autonómica'])
  })

  it('permite marcar varias a la vez, con su clasificación completa', () => {
    renderizar()

    fireEvent.click(screen.getByRole('checkbox', { name: /Senior/ }))
    expect(titulos()).toEqual(['Cadete Masculino · Liga Autonómica', 'Senior · Primera División'])
    expect(screen.getByText('(2 de 2)')).toBeInTheDocument()
    const senior = screen.getByRole('heading', { name: 'Senior · Primera División' }).closest('section')!
    expect(within(senior).getAllByRole('row')).toHaveLength(1 + SENIOR.filas.length)
  })

  it('"Ninguno" las quita todas y "Todos" las marca todas', () => {
    renderizar()

    fireEvent.click(screen.getByRole('button', { name: 'Ninguno' }))
    expect(titulos()).toEqual([])
    expect(screen.getByText('Ningún equipo seleccionado')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Todos' }))
    expect(titulos()).toHaveLength(2)
  })
})

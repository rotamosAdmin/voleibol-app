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
  // Solo las tarjetas de clasificación: el panel móvil (#743) tiene su propio rótulo "Equipos".
  return screen
    .queryAllByRole('heading', { level: 2 })
    .filter((t) => !t.closest('[role="dialog"]'))
    .map((t) => t.textContent ?? '')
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

  describe('en móvil (feature #743)', () => {
    it('barra plegada "Equipos (k de N)" que abre la lista en un panel', () => {
      renderizar()

      fireEvent.click(screen.getByRole('button', { name: 'Equipos (1 de 2)' }))

      const panel = screen.getByRole('dialog', { name: 'Equipos' })
      expect(within(panel).getAllByRole('checkbox').map((c) => (c as HTMLInputElement).checked)).toEqual([true, false])
      expect(within(panel).getByRole('button', { name: 'Aplicar' })).toBeInTheDocument()
    })

    it('la selección del panel no se aplica hasta "Aplicar"', () => {
      renderizar()
      fireEvent.click(screen.getByRole('button', { name: 'Equipos (1 de 2)' }))
      const panel = screen.getByRole('dialog', { name: 'Equipos' })

      fireEvent.click(within(panel).getByRole('button', { name: 'Todos' }))
      expect(titulos()).toEqual(['Cadete Masculino · Liga Autonómica'])

      fireEvent.click(within(panel).getByRole('button', { name: 'Aplicar' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(titulos()).toEqual(['Cadete Masculino · Liga Autonómica', 'Senior · Primera División'])
      expect(screen.getByRole('button', { name: 'Equipos (2 de 2)' })).toBeInTheDocument()
    })

    it('cerrar sin aplicar descarta los cambios; al reabrir muestra la selección aplicada', () => {
      renderizar()
      fireEvent.click(screen.getByRole('button', { name: 'Equipos (1 de 2)' }))

      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ninguno' }))
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(titulos()).toEqual(['Cadete Masculino · Liga Autonómica'])
      fireEvent.click(screen.getByRole('button', { name: 'Equipos (1 de 2)' }))
      expect(within(screen.getByRole('dialog')).getAllByRole('checkbox').map((c) => (c as HTMLInputElement).checked)).toEqual([true, false])
    })
  })
})

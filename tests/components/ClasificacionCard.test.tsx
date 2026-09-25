import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import ClasificacionCard from '@/components/deportista/ClasificacionCard'
import type { ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'

const CLASIFICACION: ClasificacionDeEquipo = {
  competicionId: 'c1',
  competicionEtiqueta: 'Liga deportista',
  equipoId: 'eq1',
  filas: [
    {
      equipoId: 'eq1',
      equipoNombre: 'Cadete Negro',
      posicion: 1,
      puntos: 10,
      partidosJugados: 3,
      partidosGanados: 3,
      partidosPerdidos: 0,
    },
  ],
}

describe('ClasificacionCard', () => {
  it('sin clasificaciones, muestra el EmptyState "Clasificación no disponible"', () => {
    render(<ClasificacionCard clasificaciones={[]} resultados={[]} />)

    expect(screen.getByText('Clasificación no disponible')).toBeInTheDocument()
  })

  it('con clasificación, muestra la etiqueta de la competición', () => {
    render(<ClasificacionCard clasificaciones={[CLASIFICACION]} resultados={[]} />)

    expect(screen.getByText('Liga deportista')).toBeInTheDocument()
    expect(screen.queryByText('Clasificación no disponible')).not.toBeInTheDocument()
  })
})

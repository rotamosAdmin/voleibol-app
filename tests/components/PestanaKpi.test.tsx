import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import PestanaKpi from '@/app/admin/ajustes/kpi/PestanaKpi'

// Feature #774: Ajustes › KPI — visitas de la web pública de los últimos 7 y
// 30 días, por página y en total; sin visitas, un EmptyState y no una tabla a ceros.

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

describe('PestanaKpi', () => {
  it('sin ninguna visita registrada muestra el estado vacío, sin tabla', () => {
    render(
      <PestanaKpi
        resumen={{
          hayVisitas: false,
          paginas: [
            { pagina: 'partidos', ultimos7: 0, ultimos30: 0 },
            { pagina: 'clasificacion', ultimos7: 0, ultimos30: 0 },
          ],
        }}
      />
    )

    expect(screen.getByText('Todavía no hay visitas')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('con visitas, el total de 7 y 30 días y el desglose de Partidos y Clasificación', () => {
    render(
      <PestanaKpi
        resumen={{
          hayVisitas: true,
          paginas: [
            { pagina: 'partidos', ultimos7: 1200, ultimos30: 3400 },
            { pagina: 'clasificacion', ultimos7: 30, ultimos30: 80 },
          ],
        }}
      />
    )

    expect(screen.queryByText('Todavía no hay visitas')).not.toBeInTheDocument()
    const tabla = screen.getByRole('table')
    const filas = Array.from(tabla.querySelectorAll('tbody tr')).map((fila) =>
      Array.from(fila.querySelectorAll('td')).map((celda) => celda.textContent)
    )
    expect(filas).toEqual([
      ['Partidos', '1200', '3400'],
      ['Clasificación', '30', '80'],
      ['Total', '1230', '3480'],
    ])
  })
})

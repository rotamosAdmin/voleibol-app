import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import ClasificacionCard from '@/components/deportista/ClasificacionCard'
import type { ClasificacionDeEquipo, FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'

afterEach(() => {
  vi.restoreAllMocks()
})

// jsdom no calcula layout real: clientHeight es 0 por defecto. `ClasificacionCard`
// lo usa para saber cuántas filas caben (issue #516) — sin esto, siempre
// recortaría al respaldo `FILAS_VISIBLES_INICIAL` (5), sin importar cuántas
// quepan de verdad. Mismo patrón que `MiEquipoCard.test.tsx` (issue #504).
function stubAltoContenedor(alto: number) {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(alto)
}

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
      clubIdExterno: '21',
      proveedorCode: 'fmvb',
    },
    {
      equipoId: null,
      equipoNombre: 'Rival sin escudo',
      posicion: 2,
      puntos: 8,
      partidosJugados: 3,
      partidosGanados: 2,
      partidosPerdidos: 1,
      clubIdExterno: null,
      proveedorCode: null,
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

  // Issue #518: además de Pts/PJ ya existentes, la tabla muestra PG/PP.
  it('muestra partidos ganados y perdidos de cada fila', () => {
    // Cabecera 28px + 2 filas de 36px = 100px, para que quepan las 2 filas del fixture.
    stubAltoContenedor(100)

    render(<ClasificacionCard clasificaciones={[CLASIFICACION]} resultados={[]} />)

    const filaPropia = screen.getByText('Cadete Negro').closest('tr')
    expect(filaPropia).not.toBeNull()
    expect(filaPropia!.textContent).toContain('3') // PG del equipo propio
    expect(filaPropia!.textContent).toContain('0') // PP del equipo propio

    const filaRival = screen.getByText('Rival sin escudo').closest('tr')
    expect(filaRival).not.toBeNull()
    expect(filaRival!.textContent).toContain('2') // PG del rival
    expect(filaRival!.textContent).toContain('1') // PP del rival
  })

  // Issue #477: escudo real solo en la fila con clubIdExterno; sin él, se
  // mantiene el icono neutro (sin <img>) en vez de un escudo inventado.
  it('pinta el escudo solo en la fila con clubIdExterno', () => {
    const { container } = render(<ClasificacionCard clasificaciones={[CLASIFICACION]} resultados={[]} />)

    const imagenes = container.querySelectorAll('img')
    expect(imagenes).toHaveLength(1)
    expect(imagenes[0]).toHaveAttribute('src', '/api/escudos/fmvb/21')
  })

  // Issue #516: con más alto disponible del que necesitan 5 filas, la
  // tarjeta ya no recorta al límite fijo anterior.
  it('muestra más de 5 filas cuando el contenedor mide más alto que 5 filas', () => {
    const ocho: FilaClasificacion[] = Array.from({ length: 8 }, (_, i) => ({
      equipoId: `rival-${i + 1}`,
      equipoNombre: `Equipo ${i + 1}`,
      posicion: i + 1,
      puntos: 20 - i,
      partidosJugados: 10,
      partidosGanados: 10 - i,
      partidosPerdidos: i,
      clubIdExterno: null,
      proveedorCode: null,
    }))
    const clasificacion: ClasificacionDeEquipo = { ...CLASIFICACION, filas: ocho }
    // Cabecera 28px + 7 filas de 36px = 280px.
    stubAltoContenedor(280)

    render(<ClasificacionCard clasificaciones={[clasificacion]} resultados={[]} />)

    expect(screen.getAllByRole('row')).toHaveLength(1 + 7) // cabecera + 7 filas de datos
  })

  // Issue #516: si el equipo propio queda fuera de las filas que caben, se
  // sigue añadiendo al final (mismo criterio que el recorte fijo anterior).
  it('añade el equipo propio al final si queda fuera de las filas que caben', () => {
    const ocho: FilaClasificacion[] = Array.from({ length: 8 }, (_, i) => ({
      equipoId: i === 7 ? 'eq1' : `rival-${i + 1}`,
      equipoNombre: i === 7 ? 'Cadete Negro' : `Equipo ${i + 1}`,
      posicion: i + 1,
      puntos: 20 - i,
      partidosJugados: 10,
      partidosGanados: 10 - i,
      partidosPerdidos: i,
      clubIdExterno: null,
      proveedorCode: null,
    }))
    const clasificacion: ClasificacionDeEquipo = { ...CLASIFICACION, filas: ocho }
    // Cabecera 28px + 3 filas de 36px = 136px -> solo caben 3, el propio (8º) queda fuera.
    stubAltoContenedor(136)

    render(<ClasificacionCard clasificaciones={[clasificacion]} resultados={[]} />)

    expect(screen.getByText('Cadete Negro')).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(1 + 4) // cabecera + top 3 + el propio añadido
  })
})

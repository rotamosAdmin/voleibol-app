import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import MiEquipoCard from '@/components/deportista/MiEquipoCard'
import type { MiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'

afterEach(() => {
  vi.restoreAllMocks()
})

// jsdom no calcula layout real: clientWidth/clientHeight son 0 por defecto en
// todos los elementos. `MiEquipoCard` los usa para saber cuántos avatares
// caben (issue #504) — sin esto, cualquier tarjeta con más de un jugador
// recortaría a 1 avatar + chip, sin importar cuántos quepan de verdad.
function stubTamanoContenedor(ancho: number, alto: number) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(ancho)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(alto)
}

function jugador(overrides: Partial<MiEquipoDeportista['jugadores'][number]>): MiEquipoDeportista['jugadores'][number] {
  return {
    personaId: overrides.personaId ?? 'p1',
    nombre: overrides.nombre ?? 'Jugadora',
    dorsal: overrides.dorsal ?? null,
    posiciones: overrides.posiciones ?? [],
    capitania: overrides.capitania ?? null,
    fechaAlta: overrides.fechaAlta ?? '2025-09-01',
    esYo: overrides.esYo ?? false,
  }
}

const EQUIPO_BASE: MiEquipoDeportista = {
  id: 'eq1',
  nombre: 'Cadete Negro',
  categoria: 'cadete',
  genero: 'femenino',
  tipoLiga: 'federado',
  grupo: 'Grupo A',
  escudoUrl: null,
  jugadores: [],
  cuerpoTecnico: [],
}

describe('MiEquipoCard', () => {
  // Issue #504: aunque el backend devuelve a "Marta" antes que a la propia
  // deportista (orden por dorsal), la fila de avatares debe mostrarla la
  // primera.
  it('sitúa siempre el avatar del propio deportista en primer lugar', () => {
    stubTamanoContenedor(300, 200)
    const equipo: MiEquipoDeportista = {
      ...EQUIPO_BASE,
      jugadores: [
        jugador({ personaId: 'p1', nombre: 'Marta Pérez', dorsal: 6, esYo: false }),
        jugador({ personaId: 'p2', nombre: 'Lucía Ruiz', dorsal: 4, esYo: true }),
      ],
    }

    render(<MiEquipoCard equipo={equipo} />)

    const nombres = screen.getAllByText(/Marta Pérez|Lucía Ruiz/).map((el) => el.textContent)
    expect(nombres[0]).toBe('Lucía Ruiz')
  })

  it('marca el avatar propio en verde sólido, distinto del resto', () => {
    stubTamanoContenedor(300, 200)
    const equipo: MiEquipoDeportista = {
      ...EQUIPO_BASE,
      jugadores: [
        jugador({ personaId: 'p1', nombre: 'Lucía Ruiz', esYo: true }),
        jugador({ personaId: 'p2', nombre: 'Marta Pérez', esYo: false }),
      ],
    }

    render(<MiEquipoCard equipo={equipo} />)

    expect(screen.getByText('LR')).toHaveClass('bg-club', 'text-white')
    expect(screen.getByText('MP')).toHaveClass('border-line', 'bg-line/40')
  })

  // Contenedor de 220x200: caben 3 columnas x 2 filas = 6 huecos (ver
  // constantes AVATAR_*_PX de MiEquipoCard). Con 8 jugadores, deja 5 avatares
  // visibles + el chip "+3" en el hueco 6.
  it('cuando no caben todos, recorta y muestra "+N Ver todos" en el hueco sobrante', () => {
    stubTamanoContenedor(220, 200)
    const jugadores = Array.from({ length: 8 }, (_, i) => jugador({ personaId: `p${i}`, nombre: `Jugadora ${i}`, dorsal: i }))
    const equipo: MiEquipoDeportista = { ...EQUIPO_BASE, jugadores }

    const { container } = render(<MiEquipoCard equipo={equipo} />)

    const chip = container.querySelector('span.bg-marfil')
    expect(chip?.textContent).toBe('+3')
    expect(screen.getByText('Jugadora 0')).toBeInTheDocument()
    expect(screen.getByText('Jugadora 4')).toBeInTheDocument()
    expect(screen.queryByText('Jugadora 5')).not.toBeInTheDocument()
  })

  // Con espacio de sobra, no debe aparecer el chip aunque antes el límite
  // fijo (5) lo hubiera recortado.
  it('cuando caben todos, no muestra el chip aunque supere el límite fijo anterior', () => {
    stubTamanoContenedor(600, 300)
    const jugadores = Array.from({ length: 8 }, (_, i) => jugador({ personaId: `p${i}`, nombre: `Jugadora ${i}`, dorsal: i }))
    const equipo: MiEquipoDeportista = { ...EQUIPO_BASE, jugadores }

    const { container } = render(<MiEquipoCard equipo={equipo} />)

    expect(screen.getByText('Jugadora 7')).toBeInTheDocument()
    expect(container.querySelector('span.bg-marfil')).not.toBeInTheDocument()
  })

  it('sin jugadores, muestra el mensaje de equipo vacío', () => {
    render(<MiEquipoCard equipo={EQUIPO_BASE} />)

    expect(screen.getByText('Todavía no hay jugadores dados de alta.')).toBeInTheDocument()
  })
})

import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import BloqueProximosPartidos from '@/components/resumen/BloqueProximosPartidos'
import type { ProximoPartido } from '@/lib/resumen/obtenerProximosPartidos'

const PARTIDO_FEDERADO: ProximoPartido = {
  id: '1',
  diaSemanaCorta: 'SÁB',
  diaNumero: '27',
  mesCorto: 'SEP',
  hora: '18:00',
  equipoNombre: 'Cadete Negro',
  rival: 'Leganés',
  instalacion: 'Príncipe de Asturias',
  tipoLiga: 'federado',
  temporadaId: 'temporada-1',
}

const PARTIDO_SIN_TIPO: ProximoPartido = {
  id: '2',
  diaSemanaCorta: 'DOM',
  diaNumero: '28',
  mesCorto: 'SEP',
  hora: '12:30',
  equipoNombre: 'Juvenil Verde',
  rival: 'Torrejón',
  instalacion: null,
  tipoLiga: null,
  temporadaId: 'temporada-2',
}

describe('BloqueProximosPartidos', () => {
  it('muestra cada fila con fecha, equipo vs rival, hora e instalación', () => {
    render(<BloqueProximosPartidos partidos={[PARTIDO_FEDERADO]} hrefVerTodos="/admin/temporadas" />)

    expect(screen.getByText('Próximos partidos')).toBeInTheDocument()
    expect(screen.getByText('27')).toBeInTheDocument()
    expect(screen.getByText('SEP')).toBeInTheDocument()
    expect(screen.getByText('Cadete Negro vs Leganés')).toBeInTheDocument()
    expect(screen.getByText('18:00')).toBeInTheDocument()
    expect(screen.getByText('Príncipe de Asturias')).toBeInTheDocument()
    expect(screen.getByText('Federado')).toBeInTheDocument()
  })

  it('sin instalación (partido de visitante sin lugar) no muestra esa línea', () => {
    render(<BloqueProximosPartidos partidos={[PARTIDO_SIN_TIPO]} hrefVerTodos="/admin/temporadas" />)

    expect(screen.getByText('Juvenil Verde vs Torrejón')).toBeInTheDocument()
    expect(screen.queryByText('Príncipe de Asturias')).not.toBeInTheDocument()
  })

  it('sin tipo_liga, el badge muestra el guion por defecto de etiquetaDe', () => {
    render(<BloqueProximosPartidos partidos={[PARTIDO_SIN_TIPO]} hrefVerTodos="/admin/temporadas" />)

    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('cada fila enlaza a la ficha de temporada del partido (issue #385, "Gestión del partido")', () => {
    render(<BloqueProximosPartidos partidos={[PARTIDO_FEDERADO]} hrefVerTodos="/admin/temporadas" />)

    expect(screen.getByText('Cadete Negro vs Leganés').closest('a')).toHaveAttribute('href', '/admin/temporadas/temporada-1')
  })

  it('enlaza "Ver todos" al destino recibido', () => {
    render(<BloqueProximosPartidos partidos={[PARTIDO_FEDERADO]} hrefVerTodos="/admin/temporadas" />)

    expect(screen.getByRole('link', { name: /ver todos/i })).toHaveAttribute('href', '/admin/temporadas')
  })

  it('sin partidos, muestra el EmptyState en vez de una lista vacía', () => {
    render(<BloqueProximosPartidos partidos={[]} hrefVerTodos="/admin/temporadas" />)

    expect(screen.getByText('Sin partidos programados')).toBeInTheDocument()
  })
})

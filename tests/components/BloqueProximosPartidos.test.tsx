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
  posicionPropia: null,
  posicionRival: null,
  instalacion: 'Príncipe de Asturias',
  tipoLiga: 'federado',
  fecha: '2031-10-12',
}

const PARTIDO_SIN_TIPO: ProximoPartido = {
  id: '2',
  diaSemanaCorta: 'DOM',
  diaNumero: '28',
  mesCorto: 'SEP',
  hora: '12:30',
  equipoNombre: 'Juvenil Verde',
  rival: 'Torrejón',
  posicionPropia: null,
  posicionRival: null,
  instalacion: null,
  tipoLiga: null,
  fecha: '2031-10-19',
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

  it('la casilla de fecha va rellena (bg-club/10, sin borde) con los textos en text-club', () => {
    render(<BloqueProximosPartidos partidos={[PARTIDO_FEDERADO]} hrefVerTodos="/admin/temporadas" />)

    const casilla = screen.getByText('27').parentElement!
    expect(casilla).toHaveClass('bg-club/10')
    expect(casilla).not.toHaveClass('border')
    expect(screen.getByText('27')).toHaveClass('text-club')
    expect(screen.getByText('SEP')).toHaveClass('text-club')
  })

  it('feature #799: con la posición de cada equipo al comenzar el partido', () => {
    render(<BloqueProximosPartidos partidos={[{ ...PARTIDO_FEDERADO, posicionPropia: 3, posicionRival: 5 }]} hrefVerTodos="/admin/temporadas" />)

    expect(screen.getByText('Cadete Negro (3º) vs Leganés (5º)')).toBeInTheDocument()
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

  it('cada fila enlaza a la semana del partido en el módulo Partidos (feature #755, "Gestionar partido")', () => {
    render(<BloqueProximosPartidos partidos={[PARTIDO_FEDERADO]} hrefVerTodos="/admin/temporadas" />)

    expect(screen.getByText('Cadete Negro vs Leganés').closest('a')).toHaveAttribute('href', '/admin/partidos?inicio=2031-10-12')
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

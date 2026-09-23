import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import BloqueHoyEnElClub from '@/components/resumen/BloqueHoyEnElClub'
import type { AgendaHoyEntrada } from '@/lib/resumen/obtenerAgendaHoy'

const ENTRENAMIENTO: AgendaHoyEntrada = {
  id: '1',
  inicioMinutos: 16 * 60,
  horaInicio: '16:00',
  horaFin: '17:30',
  equipoNombre: 'Infantil A',
  lugar: 'Kike Blas 1',
  pabellonId: 'pabellon-1',
  tipo: 'entrenamiento',
  detalle: 'Entrenamiento',
}

const PARTIDO: AgendaHoyEntrada = {
  id: '2',
  inicioMinutos: 19 * 60 + 30,
  horaInicio: '19:30',
  horaFin: '21:00',
  equipoNombre: 'Cadete Negro',
  lugar: 'Príncipe de Asturias',
  pabellonId: 'pabellon-2',
  tipo: 'partido',
  detalle: 'Partido vs Leganés',
}

const CANCELADO: AgendaHoyEntrada = {
  id: '3',
  inicioMinutos: 21 * 60,
  horaInicio: '21:00',
  horaFin: '22:00',
  equipoNombre: 'Senior',
  lugar: 'Kike Blas 1',
  pabellonId: 'pabellon-1',
  tipo: 'cancelado',
  detalle: 'Entrenamiento cancelado',
}

describe('BloqueHoyEnElClub', () => {
  it('muestra la fecha, el total de sesiones y cada fila con su hora, equipo y lugar', () => {
    render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={[ENTRENAMIENTO, PARTIDO]} />)

    expect(screen.getByText('Hoy en el club')).toBeInTheDocument()
    expect(screen.getByText('Lunes, 22 de septiembre')).toBeInTheDocument()
    expect(screen.getByText('2 sesiones')).toBeInTheDocument()
    expect(screen.getByText('16:00')).toBeInTheDocument()
    expect(screen.getByText('Infantil A · Entrenamiento')).toBeInTheDocument()
    expect(screen.getByText('Kike Blas 1')).toBeInTheDocument()
    expect(screen.getByText('Cadete Negro · Partido vs Leganés')).toBeInTheDocument()
  })

  it('en singular cuando solo hay una sesión', () => {
    render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={[ENTRENAMIENTO]} />)

    expect(screen.getByText('1 sesión')).toBeInTheDocument()
  })

  it('muestra el badge de tipo correspondiente por fila', () => {
    render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={[ENTRENAMIENTO, PARTIDO, CANCELADO]} />)

    expect(screen.getByText('Entrenamiento')).toBeInTheDocument()
    expect(screen.getByText('Partido')).toBeInTheDocument()
    expect(screen.getByText('Cancelado')).toBeInTheDocument()
  })

  it('enlaza al cuadrante completo', () => {
    render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={[ENTRENAMIENTO]} />)

    expect(screen.getByRole('link', { name: /ver todo el cuadrante de hoy/i })).toHaveAttribute('href', '/admin/cuadrante')
  })

  it('sin entradas, muestra el EmptyState en vez de una lista vacía', () => {
    render(<BloqueHoyEnElClub fechaLarga="Lunes, 22 de septiembre" hrefCuadrante="/admin/cuadrante" entradas={[]} />)

    expect(screen.getByText('Sin actividad hoy')).toBeInTheDocument()
    expect(screen.getByText('0 sesiones')).toBeInTheDocument()
  })
})

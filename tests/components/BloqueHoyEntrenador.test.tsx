import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import BloqueHoyEntrenador, { type EntradaHoyEntrenador } from '@/components/entrenador/BloqueHoyEntrenador'
import StatusBadge from '@/components/ui/StatusBadge'

const ENTRENAMIENTO: EntradaHoyEntrenador = {
  id: '1',
  href: '/entrenador/sesion/1',
  tipoEtiqueta: 'Entrenamiento',
  horaInicio: '16:00',
  horaFin: '17:30',
  equipoNombre: 'Infantil A',
  pabellonNombre: 'Kike Blas',
  canchaNombre: 'Pista 1',
  entrenadorEtiqueta: 'Entrenador: Roberto Martín',
  estadoBadge: <StatusBadge label="Pendiente" tono="advertencia" solido />,
  colorBorde: 'border-l-competicion',
}

const PARTIDO_CANCELADO: EntradaHoyEntrenador = {
  id: '2',
  tipoEtiqueta: 'Partido',
  horaInicio: '19:30',
  horaFin: '21:00',
  equipoNombre: 'Cadete Negro vs Leganés',
  pabellonNombre: 'Príncipe de Asturias',
  canchaNombre: null,
  entrenadorEtiqueta: 'Jornada 5 · Liga',
  estadoBadge: <StatusBadge label="Cancelado" tono="error" solido />,
  colorBorde: 'border-l-danger',
  cancelada: true,
  motivoCancelacion: 'Pabellón cerrado',
}

describe('BloqueHoyEntrenador', () => {
  it('muestra el título, el total de eventos y cada fila con su hora, equipo, tipo y ubicación', () => {
    render(<BloqueHoyEntrenador entradas={[ENTRENAMIENTO]} />)

    expect(screen.getByText('Entrenamientos y partidos de hoy')).toBeInTheDocument()
    expect(screen.getByText('1 evento')).toBeInTheDocument()
    expect(screen.getByText('16:00')).toBeInTheDocument()
    expect(screen.getByText((_, el) => el?.textContent === 'Infantil A · Entrenamiento')).toBeInTheDocument()
    expect(screen.getByText('Kike Blas · Pista 1')).toBeInTheDocument()
  })

  it('en plural cuando hay más de un evento', () => {
    render(<BloqueHoyEntrenador entradas={[ENTRENAMIENTO, PARTIDO_CANCELADO]} />)

    expect(screen.getByText('2 eventos')).toBeInTheDocument()
  })

  it('conserva la etiqueta de entrenador y sus pastillas de reasignación existentes', () => {
    const conReasignacion: EntradaHoyEntrenador = {
      ...ENTRENAMIENTO,
      contenidoExtra: <p>Sustituyes a Marcos Díaz</p>,
    }
    render(<BloqueHoyEntrenador entradas={[conReasignacion]} />)

    expect(screen.getByText('Entrenador: Roberto Martín')).toBeInTheDocument()
    expect(screen.getByText('Sustituyes a Marcos Díaz')).toBeInTheDocument()
  })

  it('una fila cancelada muestra el motivo, no navega y no ofrece "Abrir sesión"', () => {
    render(<BloqueHoyEntrenador entradas={[PARTIDO_CANCELADO]} />)

    expect(screen.getByText('Cancelado — Motivo: Pabellón cerrado')).toBeInTheDocument()
    expect(screen.queryByText('Abrir sesión')).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('una fila no cancelada con href ofrece el botón "Abrir sesión" y navega', () => {
    render(<BloqueHoyEntrenador entradas={[ENTRENAMIENTO]} />)

    expect(screen.getByText('Abrir sesión')).toBeInTheDocument()
    expect(screen.getByRole('link')).toHaveAttribute('href', '/entrenador/sesion/1')
  })

  it('sin entradas, muestra el EmptyState en vez de una lista vacía', () => {
    render(<BloqueHoyEntrenador entradas={[]} />)

    expect(screen.getByText('Sin actividad hoy')).toBeInTheDocument()
    expect(screen.getByText('0 eventos')).toBeInTheDocument()
  })
})

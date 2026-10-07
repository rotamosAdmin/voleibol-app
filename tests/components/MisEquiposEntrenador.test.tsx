import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import MisEquiposEntrenador from '@/components/entrenador/MisEquiposEntrenador'
import type { EquipoConDetalleEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
import type { MiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'

function equipo(id: string, nombre: string, extra: Partial<EquipoConDetalleEntrenador> = {}): EquipoConDetalleEntrenador {
  return { id, nombre, categoria: 'cadete', genero: 'femenino', tipoLiga: 'federado', grupo: 'Grupo A', escudoUrl: null, deportistasActivos: 14, ...extra }
}

const TRES = [equipo('e1', 'Cadete Negro'), equipo('e2', 'Juvenil Verde', { categoria: 'juvenil', grupo: 'Grupo B', deportistasActivos: 1 }), equipo('e3', 'Infantil A')]

const DETALLE: MiEquipoDeportista = {
  id: 'e1',
  nombre: 'Cadete Negro',
  categoria: 'cadete',
  genero: 'femenino',
  tipoLiga: 'federado',
  grupo: 'Grupo A',
  escudoUrl: null,
  jugadores: [{ personaId: 'p1', nombre: 'Lucía Ruiz', dorsal: 4, posiciones: [{ posicion: 'libero', esPrincipal: true }], capitania: null, fechaAlta: '2025-09-01', esYo: false }],
  cuerpoTecnico: [],
}

function renderizar(props: Partial<Parameters<typeof MisEquiposEntrenador>[0]> = {}) {
  const onSeleccionar = vi.fn()
  const onCargarDetalle = vi.fn(async () => DETALLE)
  render(
    <MisEquiposEntrenador
      equipos={TRES}
      equipoSeleccionadoId={null}
      onSeleccionar={onSeleccionar}
      onCargarDetalle={onCargarDetalle}
      {...props}
    />
  )
  return { onSeleccionar, onCargarDetalle }
}

describe('MisEquiposEntrenador', () => {
  it('muestra una tarjeta por equipo con categoría · grupo y nº de jugadoras', () => {
    renderizar()

    expect(screen.getByText('Mis equipos')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Cadete Negro/, pressed: false })).toHaveTextContent('Cadete · Grupo A')
    expect(screen.getByRole('button', { name: /Juvenil Verde/, pressed: false })).toHaveTextContent('Juvenil · Grupo B')
    expect(screen.getAllByText('14 jugadoras')).toHaveLength(2)
    expect(screen.getByText('1 jugadora')).toBeInTheDocument()
  })

  it('pulsar una tarjeta la selecciona como filtro; pulsar la ya seleccionada vuelve a "Todos" (null)', () => {
    const { onSeleccionar } = renderizar({ equipoSeleccionadoId: 'e2' })

    expect(screen.getByRole('button', { name: /Juvenil Verde/, pressed: true })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Cadete Negro/, pressed: false }))
    expect(onSeleccionar).toHaveBeenLastCalledWith('e1')

    fireEvent.click(screen.getByRole('button', { name: /Juvenil Verde/, pressed: true }))
    expect(onSeleccionar).toHaveBeenLastCalledWith(null)
  })

  it('el chevron abre el detalle del equipo (jugadoras con dorsal y posición) sin cambiar el filtro', async () => {
    const { onSeleccionar, onCargarDetalle } = renderizar()

    fireEvent.click(screen.getByRole('button', { name: 'Ver detalle de Cadete Negro' }))

    expect(onCargarDetalle).toHaveBeenCalledWith('e1')
    expect(await screen.findByRole('dialog')).toHaveTextContent('Lucía Ruiz')
    expect(screen.getByRole('dialog')).toHaveTextContent('4')
    expect(onSeleccionar).not.toHaveBeenCalled()
  })

  it('con varios equipos, "Ver todos" abre la lista completa de equipos', () => {
    renderizar()
    expect(screen.queryByRole('button', { name: /Ver equipo/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Ver todos/ }))
    expect(screen.getByRole('dialog', { name: 'Mis equipos' })).toBeInTheDocument()
  })

  it('con un único equipo, "Ver equipo" abre directamente su detalle', async () => {
    const { onCargarDetalle } = renderizar({ equipos: [TRES[0]] })

    expect(screen.queryByRole('button', { name: /Ver todos/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Ver equipo/ }))

    await waitFor(() => expect(onCargarDetalle).toHaveBeenCalledWith('e1'))
    expect(await screen.findByRole('dialog')).toHaveTextContent('Lucía Ruiz')
  })

  it('muestra como mucho 3 tarjetas; si el seleccionado queda fuera, ocupa la última', () => {
    const cuatro = [...TRES, equipo('e4', 'Senior B')]
    renderizar({ equipos: cuatro, equipoSeleccionadoId: 'e4' })

    const tarjetas = Array.from(document.querySelectorAll('button[aria-pressed]'))
    expect(tarjetas.map((t) => t.querySelector('.font-bold')?.textContent)).toEqual(['Cadete Negro', 'Juvenil Verde', 'Senior B'])
  })

  it('sin equipos, muestra el EmptyState y ningún enlace de cabecera', () => {
    renderizar({ equipos: [] })

    expect(screen.getByText('Sin equipos asignados')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ver todos|Ver equipo/ })).not.toBeInTheDocument()
  })
})

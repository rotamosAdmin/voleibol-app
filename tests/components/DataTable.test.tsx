import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'

const routerPush = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush }),
}))

beforeEach(() => {
  routerPush.mockReset()
})

type Fila = { id: string; nombre: string; edad: number }

const FILAS: Fila[] = [
  { id: '1', nombre: 'Carla', edad: 30 },
  { id: '2', nombre: 'Ana', edad: 25 },
  { id: '3', nombre: 'Beatriz', edad: 40 },
]

const COLUMNAS: DataTableColumna<Fila>[] = [
  { id: 'nombre', etiqueta: 'Nombre', ordenable: true, valorOrden: (f) => f.nombre, render: (f) => f.nombre },
  { id: 'edad', etiqueta: 'Edad', ordenable: true, valorOrden: (f) => f.edad, render: (f) => String(f.edad) },
]

describe('DataTable', () => {
  it('muestra el estado vacío cuando no hay filas', () => {
    render(<DataTable columnas={COLUMNAS} filas={[]} claveFila={(f) => f.id} estadoVacio={<p>Nada por aquí</p>} />)
    expect(screen.getByText('Nada por aquí')).toBeInTheDocument()
  })

  it('renderiza una fila por cada elemento, con sus columnas', () => {
    render(<DataTable columnas={COLUMNAS} filas={FILAS} claveFila={(f) => f.id} estadoVacio={<p>Vacío</p>} />)
    expect(screen.getByText('Carla')).toBeInTheDocument()
    expect(screen.getByText('Ana')).toBeInTheDocument()
    expect(screen.getByText('25')).toBeInTheDocument()
  })

  it('ordena al pulsar una cabecera ordenable, alternando asc/desc', async () => {
    const usuario = userEvent.setup()
    render(<DataTable columnas={COLUMNAS} filas={FILAS} claveFila={(f) => f.id} estadoVacio={<p>Vacío</p>} />)

    const filasVisibles = () => screen.getAllByRole('row').slice(1) // sin la cabecera

    await usuario.click(screen.getByRole('button', { name: /Nombre/ }))
    expect(within(filasVisibles()[0]).getByText('Ana')).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: /Nombre/ }))
    expect(within(filasVisibles()[0]).getByText('Carla')).toBeInTheDocument()
  })

  it('pagina cuando hay más filas que pageSize', async () => {
    const usuario = userEvent.setup()
    render(<DataTable columnas={COLUMNAS} filas={FILAS} claveFila={(f) => f.id} estadoVacio={<p>Vacío</p>} pageSize={2} />)

    expect(screen.getByText('Página 1 de 2')).toBeInTheDocument()
    expect(screen.queryByText('Beatriz')).not.toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: 'Página siguiente' }))
    expect(screen.getByText('Beatriz')).toBeInTheDocument()
  })

  it('muestra las acciones por fila cuando se pasan', () => {
    render(
      <DataTable
        columnas={COLUMNAS}
        filas={FILAS}
        claveFila={(f) => f.id}
        accionesPorFila={(f) => <button>Editar {f.nombre}</button>}
        estadoVacio={<p>Vacío</p>}
      />
    )
    expect(screen.getByRole('button', { name: 'Editar Carla' })).toBeInTheDocument()
  })

  it('navega al pulsar una fila cuando se pasa filaHref (issue #297)', async () => {
    const usuario = userEvent.setup()
    render(
      <DataTable
        columnas={COLUMNAS}
        filas={FILAS}
        claveFila={(f) => f.id}
        filaHref={(f) => `/personas/${f.id}`}
        estadoVacio={<p>Vacío</p>}
      />
    )

    await usuario.click(screen.getByText('Carla'))
    expect(routerPush).toHaveBeenCalledWith('/personas/1')
  })

  it('no navega al pulsar las acciones de una fila con filaHref', async () => {
    const usuario = userEvent.setup()
    render(
      <DataTable
        columnas={COLUMNAS}
        filas={FILAS}
        claveFila={(f) => f.id}
        filaHref={(f) => `/personas/${f.id}`}
        accionesPorFila={(f) => <button>Editar {f.nombre}</button>}
        estadoVacio={<p>Vacío</p>}
      />
    )

    await usuario.click(screen.getByRole('button', { name: 'Editar Carla' }))
    expect(routerPush).not.toHaveBeenCalled()
  })
})

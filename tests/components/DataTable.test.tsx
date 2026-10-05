import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useState } from 'react'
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

describe('DataTable — selección múltiple (issue #567)', () => {
  function TablaConSeleccion({ inicial = [] as string[], pageSize = 10 }) {
    const [seleccionadas, setSeleccionadas] = useState<string[]>(inicial)
    return (
      <>
        <p data-testid="seleccion">{[...seleccionadas].sort().join(',')}</p>
        <DataTable
          columnas={COLUMNAS}
          filas={FILAS}
          claveFila={(f) => f.id}
          estadoVacio={<p>Vacío</p>}
          pageSize={pageSize}
          seleccion={{ seleccionadas, onCambiar: setSeleccionadas, etiquetaFila: (f) => f.nombre }}
        />
      </>
    )
  }

  it('sin la prop no muestra casillas', () => {
    render(<DataTable columnas={COLUMNAS} filas={FILAS} claveFila={(f) => f.id} estadoVacio={<p>Vacío</p>} />)
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('marca y desmarca filas sueltas', async () => {
    const usuario = userEvent.setup()
    render(<TablaConSeleccion />)

    await usuario.click(screen.getByRole('checkbox', { name: 'Seleccionar Ana' }))
    await usuario.click(screen.getByRole('checkbox', { name: 'Seleccionar Carla' }))
    expect(screen.getByTestId('seleccion')).toHaveTextContent('1,2')

    await usuario.click(screen.getByRole('checkbox', { name: 'Seleccionar Ana' }))
    expect(screen.getByTestId('seleccion')).toHaveTextContent(/^1$/)
  })

  it('"Seleccionar todas" marca también las filas de otras páginas, y vuelve a desmarcarlas', async () => {
    const usuario = userEvent.setup()
    render(<TablaConSeleccion pageSize={2} />)

    await usuario.click(screen.getByRole('checkbox', { name: 'Seleccionar todas' }))
    expect(screen.getByTestId('seleccion')).toHaveTextContent('1,2,3')
    expect(screen.getByRole('checkbox', { name: 'Seleccionar todas' })).toBeChecked()

    await usuario.click(screen.getByRole('checkbox', { name: 'Seleccionar todas' }))
    expect(screen.getByTestId('seleccion')).toHaveTextContent(/^$/)
  })

  it('con una selección parcial, la casilla de cabecera queda indeterminada', () => {
    render(<TablaConSeleccion inicial={['2']} />)
    const casilla = screen.getByRole('checkbox', { name: 'Seleccionar todas' }) as HTMLInputElement
    expect(casilla.checked).toBe(false)
    expect(casilla.indeterminate).toBe(true)
  })

  it('marcar la casilla de una fila navegable no dispara la navegación', async () => {
    const usuario = userEvent.setup()
    function TablaNavegable() {
      const [seleccionadas, setSeleccionadas] = useState<string[]>([])
      return (
        <DataTable
          columnas={COLUMNAS}
          filas={FILAS}
          claveFila={(f) => f.id}
          estadoVacio={<p>Vacío</p>}
          filaHref={(f) => `/personas/${f.id}`}
          seleccion={{ seleccionadas, onCambiar: setSeleccionadas, etiquetaFila: (f) => f.nombre }}
        />
      )
    }
    render(<TablaNavegable />)

    await usuario.click(screen.getByRole('checkbox', { name: 'Seleccionar Ana' }))
    expect(screen.getByRole('checkbox', { name: 'Seleccionar Ana' })).toBeChecked()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('con ordenExterno no reordena por su cuenta: avisa al pulsar la cabecera y pinta el orden recibido (feature #632)', async () => {
    const usuario = userEvent.setup()
    const onCambiar = vi.fn()
    render(
      <DataTable
        columnas={COLUMNAS}
        filas={FILAS}
        claveFila={(f) => f.id}
        estadoVacio={<p>Vacío</p>}
        ordenExterno={{ orden: { columnaId: 'nombre', direccion: 'asc' }, onCambiar }}
      />
    )

    const filas = () => within(screen.getByRole('table')).getAllByRole('row').slice(1).map((f) => f.textContent)
    // Las filas se pintan tal cual llegan, aunque el orden diga "nombre asc".
    expect(filas()[0]).toContain('Carla')

    await usuario.click(screen.getByRole('button', { name: /Nombre/ }))
    expect(onCambiar).toHaveBeenLastCalledWith({ columnaId: 'nombre', direccion: 'desc' })
    await usuario.click(screen.getByRole('button', { name: /Edad/ }))
    expect(onCambiar).toHaveBeenLastCalledWith({ columnaId: 'edad', direccion: 'asc' })
    expect(filas()[0]).toContain('Carla')
  })
})

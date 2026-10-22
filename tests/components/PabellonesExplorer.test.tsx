import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PabellonesExplorer from '@/app/admin/pabellones/PabellonesExplorer'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

vi.mock('@/app/admin/pabellones/actions', () => ({
  actualizarPabellon: vi.fn(),
  borrarPabellon: vi.fn(),
  cambiarImagenPabellon: vi.fn(),
  cerrarPabellon: vi.fn(),
  crearPabellon: vi.fn(),
  reabrirPabellon: vi.fn(),
}))
vi.mock('@/app/admin/pabellones/canchasActions', () => ({
  actualizarCancha: vi.fn(),
  actualizarBalonesCancha: vi.fn(),
  borrarCancha: vi.fn(),
  cerrarCancha: vi.fn(),
  reabrirCancha: vi.fn(),
  crearCancha: vi.fn(),
}))

function cancha(id: string, disponiblesV4000 = 10) {
  return {
    id,
    nombre: `Cancha ${id}`,
    balones: { v4000: 10 },
    disponibles: { v4000: disponiblesV4000 },
    disponible: true,
    cierre_fecha_fin: null,
    efectivamenteDisponible: true,
  }
}

function pabellon(id: string, nombre: string, o: Record<string, unknown> = {}) {
  return {
    id,
    nombre,
    direccion: `Calle ${nombre}, Collado Villalba`,
    disponible: true,
    cierre_fecha_fin: null,
    sede_partidos: false,
    proveedor_direccion_id: null,
    proveedor_direccion_nombre: null,
    pabellon_externo_id: null,
    tipo: 'pabellon' as const,
    descripcion: null,
    imagen_url: null,
    checklist: [],
    incidenciasBalones: [],
    canchas: [cancha(`${id}-1`)],
    ...o,
  }
}

const PABELLONES = [
  pabellon('p1', 'Municipal', { canchas: [cancha('p1-1', 8)], imagen_url: 'https://x.test/foto.jpg' }),
  pabellon('p2', 'Matarrubia'),
  pabellon('p3', 'Peñalba', { disponible: false }),
  pabellon('p4', 'Las Canchas', { tipo: 'exterior' as const }),
]

function montar(o: Partial<React.ComponentProps<typeof PabellonesExplorer>> = {}) {
  return render(
    <PabellonesExplorer pabellones={PABELLONES} proveedores={[]} avisosBalones soloLectura={false} soloBalones={false} {...o} />
  )
}

/** Tarjeta de indicador cuyo rótulo es `titulo` (el rótulo «Estado» también está en el filtro). */
function indicador(titulo: string) {
  return screen.getAllByText(titulo).map((e) => e.closest('.h-full')).find(Boolean) as HTMLElement
}

describe('PabellonesExplorer', () => {
  it('cabecera, buscador, filtros y botón de alta como el mockup', () => {
    montar()
    expect(screen.getByRole('heading', { name: 'Pabellones y canchas' })).toBeInTheDocument()
    expect(screen.getByText('Gestiona los pabellones y canchas de tu club.')).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/Buscar por nombre, dirección o localidad/)).toBeInTheDocument()
    expect(screen.getAllByRole('combobox')).toHaveLength(2)
    expect(screen.getByRole('button', { name: /Nuevo pabellón/ })).toBeInTheDocument()
  })

  it('los cuatro indicadores salen de los datos reales', () => {
    montar()
    expect(indicador('Total pabellones')).toHaveTextContent('4')
    expect(indicador('Pabellones activos')).toHaveTextContent('3')
    expect(indicador('Pabellones inactivos')).toHaveTextContent('1')
    expect(indicador('Requieren atención')).toHaveTextContent('1')
  })

  it('la tabla tiene miniatura, tipo, dirección, estado e indicador de canchas', () => {
    montar()
    const tabla = screen.getByRole('table')
    const cabeceras = within(tabla).getAllByRole('columnheader').map((c) => c.textContent?.trim())
    expect(cabeceras.slice(0, 5)).toEqual(['Nombre', 'Tipo', 'Canchas', 'Dirección', 'Estado'])
    expect(cabeceras).toContain('Acciones')
    const fila = within(tabla).getByText('Municipal').closest('tr')!
    expect(fila.querySelector('img')).toHaveAttribute('src', 'https://x.test/foto.jpg')
    expect(within(fila).getByText('Pabellón')).toBeInTheDocument()
    // Nº de canchas del pabellón, en su columna (entre Tipo y Dirección).
    expect(fila.querySelectorAll('td')[2]).toHaveTextContent(/^1$/)
    expect(within(fila).getByText('Activo')).toBeInTheDocument()
    expect(within(fila).getByText('1 cancha')).toBeInTheDocument()
    expect(within(fila).getByText(/con faltantes de balones: Faltan 2 balones en 1 cancha/)).toBeInTheDocument()
    expect(within(tabla).getByText('Peñalba').closest('tr')).toHaveTextContent('Inactivo')
    expect(within(tabla).getByText('Las Canchas').closest('tr')).toHaveTextContent('Exterior')
    expect(screen.getByText('Mostrando 1 - 4 de 4 pabellones')).toBeInTheDocument()
  })

  it('sin datos de balones: sin avisos, sin indicador de atención y con el motivo explícito', () => {
    montar({ avisosBalones: false })
    expect(screen.queryByText('Requieren atención')).not.toBeInTheDocument()
    expect(screen.queryByText('1 cancha')).not.toBeInTheDocument()
    expect(screen.getByText(/No se ha podido comprobar la disponibilidad de balones/)).toBeInTheDocument()
  })

  it('busca por nombre y por dirección/localidad, sin distinguir acentos', async () => {
    montar()
    const buscador = screen.getByPlaceholderText(/Buscar por nombre, dirección o localidad/)
    await userEvent.type(buscador, 'penalba')
    const tabla = screen.getByRole('table')
    expect(within(tabla).getByText('Peñalba')).toBeInTheDocument()
    expect(within(tabla).queryByText('Municipal')).not.toBeInTheDocument()
    await userEvent.clear(buscador)
    await userEvent.type(buscador, 'collado villalba')
    expect(within(tabla).getByText('Municipal')).toBeInTheDocument()
    expect(within(tabla).getByText('Peñalba')).toBeInTheDocument()
  })

  it('los filtros de estado y tipo se combinan con la búsqueda', async () => {
    montar()
    const [estado, tipo] = screen.getAllByRole('combobox')
    const tabla = screen.getByRole('table')

    await userEvent.selectOptions(tipo, 'exterior')
    expect(within(tabla).getByText('Las Canchas')).toBeInTheDocument()
    expect(within(tabla).queryByText('Municipal')).not.toBeInTheDocument()

    await userEvent.selectOptions(tipo, 'todos')
    await userEvent.selectOptions(estado, 'inactivos')
    expect(within(tabla).getByText('Peñalba')).toBeInTheDocument()
    expect(within(tabla).queryByText('Matarrubia')).not.toBeInTheDocument()

    await userEvent.selectOptions(estado, 'atencion')
    expect(within(tabla).getByText('Municipal')).toBeInTheDocument()
    expect(within(tabla).queryByText('Peñalba')).not.toBeInTheDocument()

    await userEvent.selectOptions(estado, 'activos')
    await userEvent.type(screen.getByPlaceholderText(/Buscar por nombre/), 'matarrubia')
    expect(within(tabla).getByText('Matarrubia')).toBeInTheDocument()
    expect(within(tabla).queryByText('Municipal')).not.toBeInTheDocument()
  })

  it('el lápiz abre el panel lateral "Editar pabellón" con la alerta y las canchas', async () => {
    montar()
    await userEvent.click(screen.getAllByRole('button', { name: /Editar Municipal/ })[0])
    const panel = screen.getByRole('dialog')
    expect(within(panel).getByRole('heading', { name: 'Editar pabellón' })).toBeInTheDocument()
    expect(within(panel).getByText('Este pabellón requiere atención')).toBeInTheDocument()
    expect(within(panel).getByText('Canchas del pabellón (1)')).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Añadir cancha' })).toBeInTheDocument()
    // El listado sigue ahí detrás.
    expect(screen.getByRole('table')).toBeInTheDocument()
    await userEvent.click(within(panel).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('el menú ⋮ ofrece abrir, marcar no disponible y eliminar', async () => {
    montar()
    await userEvent.click(screen.getByRole('button', { name: 'Más opciones de Matarrubia' }))
    const menu = screen.getByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: /Editar y ver canchas/ })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: /Marcar no disponible/ })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: /Eliminar/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Más opciones de Peñalba' }))
    expect(screen.getByRole('menuitem', { name: /Reabrir/ })).toBeInTheDocument()
  })

  it('«Nuevo pabellón» abre el panel de alta', async () => {
    montar()
    await userEvent.click(screen.getByRole('button', { name: /Nuevo pabellón/ }))
    expect(within(screen.getByRole('dialog')).getByRole('heading', { name: 'Nuevo pabellón' })).toBeInTheDocument()
  })

  it('en solo lectura no hay «Nuevo pabellón» ni acciones de gestión', async () => {
    montar({ soloLectura: true })
    expect(screen.queryByRole('button', { name: /Nuevo pabellón/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Más opciones de Matarrubia' }))
    expect(screen.getByRole('menuitem', { name: /Ver pabellón y canchas/ })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /Eliminar/ })).not.toBeInTheDocument()
  })

  it('sin pabellones: estado vacío con EmptyState', () => {
    montar({ pabellones: [] })
    expect(screen.getByText('Sin pabellones')).toBeInTheDocument()
  })

  it('sin coincidencias: "Sin resultados"', async () => {
    montar()
    await userEvent.type(screen.getByPlaceholderText(/Buscar por nombre/), 'zzzz')
    expect(screen.getByText('Sin resultados')).toBeInTheDocument()
  })
})

describe('PabellonesExplorer (feature #267)', () => {
  it('el triángulo de advertencia abre el pabellón con el aviso y las incidencias a la vista', async () => {
    montar({
      pabellones: [
        pabellon('p1', 'Municipal', {
          canchas: [cancha('p1-1', 8)],
          incidenciasBalones: [{ id: 'i1', canchaId: 'p1-1', tipoBalon: 'v4000', faltantes: 2, descripcion: 'Faltan 2 balones V4000 al finalizar el entrenamiento.', fecha: '2026-10-20T10:00:00Z' }],
        }),
      ],
      enlaceOperaciones: true,
    })
    await userEvent.click(screen.getByRole('button', { name: /Ver la incidencia de Municipal/ }))
    const panel = screen.getByRole('dialog')
    expect(within(panel).getByText('Este pabellón requiere atención')).toBeInTheDocument()
    expect(within(panel).getByText('Incidencia abierta')).toBeInTheDocument()
    expect(within(panel).getByText(/Faltan 2 balones V4000 al finalizar el entrenamiento/)).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Resolver en Operaciones' })).toHaveAttribute('href', '/admin/operaciones?tipo=incidencia')
  })

  it('pulsar la fila del pabellón abre su detalle, con los detalles del aviso plegados', async () => {
    montar()
    await userEvent.click(within(screen.getByRole('table')).getByText('Matarrubia'))
    const panel = screen.getByRole('dialog')
    expect(within(panel).getByRole('heading', { name: 'Editar pabellón' })).toBeInTheDocument()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilaPabellon from '@/app/admin/pabellones/FilaPabellon'
import {
  actualizarPabellon,
  borrarPabellon,
  cerrarPabellon,
  reabrirPabellon,
} from '@/app/admin/pabellones/actions'
import { textareaJuntoAEtiqueta } from './helpers/porEtiqueta'

// Migrado a Server Action en la techdebt #118: el componente llama a
// actualizarPabellon()/borrarPabellon() (app/admin/pabellones/actions.ts) en
// vez de al SDK de Supabase directamente. El mensaje de error de FK
// (mensajeErrorBorrado) ahora lo traduce la propia Server Action — el
// componente solo muestra lo que le llega en `resultado.error`.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/pabellones/actions', () => ({
  actualizarPabellon: vi.fn(),
  borrarPabellon: vi.fn(),
  cerrarPabellon: vi.fn(),
  reabrirPabellon: vi.fn(),
}))

const CANCHA = {
  id: 'cancha-1',
  nombre: 'Pista 1',
  balones_v4000: 10,
  balones_v5000: 0,
  disponiblesV4000: 8,
  disponiblesV5000: 0,
  disponible: true,
  cierre_fecha_fin: null,
  efectivamenteDisponible: true,
}

function crearPabellon(
  overrides: Partial<{
    id: string
    nombre: string
    direccion: string | null
    disponible: boolean
    cierre_fecha_fin: string | null
    sede_partidos: boolean
    proveedor_direccion_id: string | null
    proveedor_direccion_nombre: string | null
    pabellon_externo_id: string | null
    canchas: typeof CANCHA[]
  }> = {}
) {
  return {
    id: 'pabellon-1',
    nombre: 'Pabellón Norte',
    direccion: 'Calle Mayor, 1',
    disponible: true,
    cierre_fecha_fin: null,
    sede_partidos: false,
    proveedor_direccion_id: null,
    proveedor_direccion_nombre: null,
    pabellon_externo_id: null,
    canchas: [] as (typeof CANCHA)[],
    ...overrides,
  }
}

describe('FilaPabellon', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(actualizarPabellon).mockReset()
    vi.mocked(borrarPabellon).mockReset()
    vi.mocked(cerrarPabellon).mockReset()
    vi.mocked(reabrirPabellon).mockReset()
  })

  it('renderiza sus FilaCancha hijas y el FormularioCancha para añadir otra cancha', () => {
    render(<FilaPabellon pabellon={crearPabellon({ canchas: [CANCHA] })} proveedores={[]} />)

    expect(screen.getByText('Pista 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ Añadir otra cancha' })).toBeInTheDocument()
  })

  it('guardar sin nombre: muestra el error y no llama a la Server Action', async () => {
    const usuario = userEvent.setup()
    render(<FilaPabellon pabellon={crearPabellon()} proveedores={[]} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    const [inputNombre] = screen.getAllByRole('textbox')
    await usuario.clear(inputNombre)
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('El nombre no puede quedar vacío.')).toBeInTheDocument()
    expect(actualizarPabellon).not.toHaveBeenCalled()
  })

  // Issue #509
  it('marcar como sede de partidos sin dirección: muestra el error y no llama a la Server Action', async () => {
    const usuario = userEvent.setup()
    render(<FilaPabellon pabellon={crearPabellon({ direccion: null })} proveedores={[]} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.click(screen.getByRole('checkbox', { name: /Sede de partidos/ }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText(/necesita dirección/i)).toBeInTheDocument()
    expect(actualizarPabellon).not.toHaveBeenCalled()
  })

  it('guardar correcto: llama a actualizarPabellon(id, nombre, direccion), sale de edición y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarPabellon).mockResolvedValue({ ok: true })
    render(<FilaPabellon pabellon={crearPabellon()} proveedores={[]} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    const [inputNombre, inputDireccion] = screen.getAllByRole('textbox')
    await usuario.clear(inputNombre)
    await usuario.type(inputNombre, '  Pabellón Sur  ')
    await usuario.clear(inputDireccion)
    await usuario.type(inputDireccion, 'Calle Nueva, 2')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await screen.findByRole('button', { name: 'Editar' })
    expect(routerRefresh).toHaveBeenCalled()
    expect(actualizarPabellon).toHaveBeenCalledWith('pabellon-1', '  Pabellón Sur  ', 'Calle Nueva, 2', false, null, null)
  })

  it('borrar con confirm() cancelado: no llama a la Server Action', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    render(<FilaPabellon pabellon={crearPabellon()} proveedores={[]} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(borrarPabellon).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('borrar confirmado: llama a borrarPabellon(id, nombre) y refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(borrarPabellon).mockResolvedValue({ ok: true })
    render(<FilaPabellon pabellon={crearPabellon()} proveedores={[]} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(confirm).toHaveBeenCalledWith(
      '¿Borrar el pabellón "Pabellón Norte" y sus canchas? Esta acción no se puede deshacer.'
    )
    await screen.findByRole('button', { name: 'Borrar' })
    expect(routerRefresh).toHaveBeenCalled()
    expect(borrarPabellon).toHaveBeenCalledWith('pabellon-1', 'Pabellón Norte')
  })

  it('borrar con error de FK: muestra el mensaje que devuelve la Server Action', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(borrarPabellon).mockResolvedValue({
      ok: false,
      error:
        'No se puede borrar "Pabellón Norte" porque todavía tiene entrenamientos, partidos u horarios asociados. Elimina primero esos elementos.',
    })
    render(<FilaPabellon pabellon={crearPabellon()} proveedores={[]} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(
      await screen.findByText(
        'No se puede borrar "Pabellón Norte" porque todavía tiene entrenamientos, partidos u horarios asociados. Elimina primero esos elementos.'
      )
    ).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('disponible: muestra "Marcar no disponible", sin badge de cerrado', () => {
    render(<FilaPabellon pabellon={crearPabellon()} proveedores={[]} />)

    expect(screen.getByRole('button', { name: 'Marcar no disponible' })).toBeInTheDocument()
    expect(screen.queryByText(/Cerrado/)).not.toBeInTheDocument()
  })

  it('cerrar sin motivo: muestra el error y no llama a la Server Action', async () => {
    const usuario = userEvent.setup()
    render(<FilaPabellon pabellon={crearPabellon()} proveedores={[]} />)

    await usuario.click(screen.getByRole('button', { name: 'Marcar no disponible' }))
    const dialogo = screen.getByRole('dialog')
    await usuario.click(within(dialogo).getByRole('button', { name: 'Marcar no disponible' }))

    expect(await screen.findByText('Indica el motivo del cierre.')).toBeInTheDocument()
    expect(cerrarPabellon).not.toHaveBeenCalled()
  })

  it('cerrar con motivo: llama a cerrarPabellon(id, motivo, fechaFin) y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(cerrarPabellon).mockResolvedValue({ ok: true })
    render(<FilaPabellon pabellon={crearPabellon()} proveedores={[]} />)

    await usuario.click(screen.getByRole('button', { name: 'Marcar no disponible' }))
    const dialogo = screen.getByRole('dialog')
    await usuario.type(textareaJuntoAEtiqueta('Motivo del cierre'), 'Obras planificadas')
    await usuario.click(within(dialogo).getByRole('button', { name: 'Marcar no disponible' }))

    expect(routerRefresh).toHaveBeenCalled()
    expect(cerrarPabellon).toHaveBeenCalledWith('pabellon-1', 'Obras planificadas', null)
  })

  it('no disponible: muestra el badge "Cerrado" y el botón "Reabrir", que llama a reabrirPabellon(id)', async () => {
    const usuario = userEvent.setup()
    vi.mocked(reabrirPabellon).mockResolvedValue({ ok: true })
    render(<FilaPabellon pabellon={crearPabellon({ disponible: false, cierre_fecha_fin: '2026-12-01' })} proveedores={[]} />)

    expect(screen.getByText('Cerrado hasta 2026-12-01')).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: 'Reabrir' }))

    expect(routerRefresh).toHaveBeenCalled()
    expect(reabrirPabellon).toHaveBeenCalledWith('pabellon-1')
  })
})

describe('FilaPabellon en solo lectura (feature #603)', () => {
  it('muestra el pabellón y sus canchas sin ninguna acción de edición', () => {
    render(<FilaPabellon pabellon={crearPabellon({ canchas: [CANCHA] })} proveedores={[]} soloLectura />)

    expect(screen.getByText('Pabellón Norte')).toBeInTheDocument()
    expect(screen.getByText(CANCHA.nombre)).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { responderConfirmacion } from '../setup/confirmacion'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import MenuFilaPabellon from '@/app/admin/pabellones/MenuFilaPabellon'
import { borrarPabellon } from '@/app/admin/pabellones/actions'
import type { PabellonPantalla } from '@/app/admin/pabellones/modelo'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))

vi.mock('@/app/admin/pabellones/actions', () => ({
  borrarPabellon: vi.fn(),
  cerrarPabellon: vi.fn(),
  reabrirPabellon: vi.fn(),
}))

const ERROR_BORRADO = 'No se puede borrar «Benlliure»: tiene entrenamientos o partidos.'

const PABELLON: PabellonPantalla = {
  id: 'pab',
  nombre: 'Benlliure',
  direccion: null,
  disponible: true,
  cierre_fecha_fin: null,
  sede_partidos: false,
  proveedor_direccion_id: null,
  proveedor_direccion_nombre: null,
  pabellon_externo_id: null,
  tipo: 'pabellon',
  descripcion: null,
  imagen_url: null,
  canchas: [],
  checklist: [],
  incidenciasBalones: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(borrarPabellon).mockResolvedValue({ ok: false, error: ERROR_BORRADO })
})

async function borrarConError() {
  const usuario = userEvent.setup()
  render(
    <div>
      <MenuFilaPabellon pabellon={PABELLON} soloLectura={false} onAbrir={vi.fn()} />
      <p>Fuera del menú</p>
    </div>
  )
  await usuario.click(screen.getByRole('button', { name: 'Más opciones de Benlliure' }))
  await usuario.click(screen.getByRole('menuitem', { name: 'Eliminar' }))
  await responderConfirmacion(true)
  expect(await screen.findByRole('alert')).toHaveTextContent(ERROR_BORRADO)
  return usuario
}

// El error de borrar un pabellón flota sobre las filas de debajo: tiene que
// poder cerrarse.
describe('MenuFilaPabellon: error al borrar', () => {
  it('se cierra con la X', async () => {
    const usuario = await borrarConError()
    await usuario.click(screen.getByRole('button', { name: 'Cerrar aviso' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('se cierra al pulsar encima', async () => {
    const usuario = await borrarConError()
    await usuario.click(screen.getByText(ERROR_BORRADO))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('se cierra al pulsar fuera', async () => {
    const usuario = await borrarConError()
    await usuario.click(screen.getByText('Fuera del menú'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('se cierra con Escape', async () => {
    const usuario = await borrarConError()
    await usuario.keyboard('{Escape}')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

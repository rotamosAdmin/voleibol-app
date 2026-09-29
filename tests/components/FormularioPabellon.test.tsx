import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioPabellon from '@/app/admin/pabellones/FormularioPabellon'
import { crearPabellon } from '@/app/admin/pabellones/actions'
import { selectJuntoAEtiqueta, inputJuntoAEtiqueta } from './helpers/porEtiqueta'

// Migrado a Server Action en la techdebt #118: el componente ya no llama al
// SDK de Supabase, llama a crearPabellon() (app/admin/pabellones/actions.ts).
// El payload exacto que arma esa acción (dos inserts encadenados, mensaje
// específico si falla el segundo) ya no es observable desde aquí — se
// mockea la acción entera y se comprueba con qué argumentos la llama el
// componente y cómo reacciona a `{ ok: true }`/`{ ok: false, error }`.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/pabellones/actions', () => ({
  crearPabellon: vi.fn(),
}))

describe('FormularioPabellon', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(crearPabellon).mockReset()
  })

  it('sin nombre, no llama a la Server Action y muestra el error', async () => {
    const usuario = userEvent.setup()
    render(<FormularioPabellon proveedores={[]} />)

    await usuario.click(screen.getByRole('button', { name: 'Añadir pabellón' }))

    expect(await screen.findByText('El nombre del pabellón es obligatorio.')).toBeInTheDocument()
    expect(crearPabellon).not.toHaveBeenCalled()
  })

  it('con "1 cancha" (por defecto): llama a crearPabellon con una sola cancha "Pista única"', async () => {
    const usuario = userEvent.setup()
    vi.mocked(crearPabellon).mockResolvedValue({ ok: true })
    render(<FormularioPabellon proveedores={[]} />)

    await usuario.type(inputJuntoAEtiqueta('Nombre del pabellón'), 'Pabellón Norte')
    await usuario.type(inputJuntoAEtiqueta('Balones V4000'), '10')
    await usuario.click(screen.getByRole('button', { name: 'Añadir pabellón' }))

    await screen.findByRole('button', { name: 'Añadir pabellón' })
    expect(routerRefresh).toHaveBeenCalled()
    expect(crearPabellon).toHaveBeenCalledWith(
      'Pabellón Norte',
      '',
      [{ nombre: 'Pista única', balonesV4000: 10, balonesV5000: 0 }],
      false,
      null,
      null
    )
  })

  it('cambiando a "2 canchas": aparecen los campos de Pista 2 y llama con dos canchas', async () => {
    const usuario = userEvent.setup()
    vi.mocked(crearPabellon).mockResolvedValue({ ok: true })
    render(<FormularioPabellon proveedores={[]} />)

    await usuario.type(inputJuntoAEtiqueta('Nombre del pabellón'), 'Pabellón Sur')
    await usuario.selectOptions(selectJuntoAEtiqueta('Número de canchas'), '2')

    expect(screen.getByText('Pista 1 · V4000')).toBeInTheDocument()
    expect(screen.getByText('Pista 2 · V4000')).toBeInTheDocument()

    await usuario.type(inputJuntoAEtiqueta('Pista 1 · V4000'), '5')
    await usuario.type(inputJuntoAEtiqueta('Pista 2 · V4000'), '7')
    await usuario.type(inputJuntoAEtiqueta('Pista 2 · V5000'), '3')

    await usuario.click(screen.getByRole('button', { name: 'Añadir pabellón' }))

    await screen.findByRole('button', { name: 'Añadir pabellón' })
    expect(crearPabellon).toHaveBeenCalledWith(
      'Pabellón Sur',
      '',
      [
        { nombre: 'Pista 1', balonesV4000: 5, balonesV5000: 0 },
        { nombre: 'Pista 2', balonesV4000: 7, balonesV5000: 3 },
      ],
      false,
      null,
      null
    )
  })

  it('si la Server Action falla al crear el pabellón, muestra su mensaje', async () => {
    const usuario = userEvent.setup()
    vi.mocked(crearPabellon).mockResolvedValue({
      ok: false,
      error: 'No se ha podido crear el pabellón: fallo de red',
    })
    render(<FormularioPabellon proveedores={[]} />)

    await usuario.type(inputJuntoAEtiqueta('Nombre del pabellón'), 'Pabellón Este')
    await usuario.click(screen.getByRole('button', { name: 'Añadir pabellón' }))

    expect(await screen.findByText('No se ha podido crear el pabellón: fallo de red')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('si falla al crear las canchas, muestra el mensaje específico de la Server Action', async () => {
    const usuario = userEvent.setup()
    vi.mocked(crearPabellon).mockResolvedValue({
      ok: false,
      error: 'El pabellón se creó, pero hubo un problema creando las canchas: fallo canchas',
    })
    render(<FormularioPabellon proveedores={[]} />)

    await usuario.type(inputJuntoAEtiqueta('Nombre del pabellón'), 'Pabellón Oeste')
    await usuario.click(screen.getByRole('button', { name: 'Añadir pabellón' }))

    expect(
      await screen.findByText('El pabellón se creó, pero hubo un problema creando las canchas: fallo canchas')
    ).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  // Issue #509
  it('marcado como sede de partidos sin dirección: no llama a la Server Action y muestra el error', async () => {
    const usuario = userEvent.setup()
    render(<FormularioPabellon proveedores={[]} />)

    await usuario.type(inputJuntoAEtiqueta('Nombre del pabellón'), 'Pabellón Norte')
    await usuario.click(screen.getByRole('checkbox', { name: /Es sede de partidos/ }))
    await usuario.click(screen.getByRole('button', { name: 'Añadir pabellón' }))

    expect(await screen.findByText(/impórtala de un proveedor/i)).toBeInTheDocument()
    expect(crearPabellon).not.toHaveBeenCalled()
  })

  it('sede de partidos con dirección: llama a crearPabellon con sedePartidos = true', async () => {
    const usuario = userEvent.setup()
    vi.mocked(crearPabellon).mockResolvedValue({ ok: true })
    render(<FormularioPabellon proveedores={[]} />)

    await usuario.type(inputJuntoAEtiqueta('Nombre del pabellón'), 'Pabellón Norte')
    await usuario.type(inputJuntoAEtiqueta('Dirección (opcional)'), 'Calle Mayor, 1')
    await usuario.click(screen.getByRole('checkbox', { name: /Es sede de partidos/ }))
    await usuario.click(screen.getByRole('button', { name: 'Añadir pabellón' }))

    await screen.findByRole('button', { name: 'Añadir pabellón' })
    expect(crearPabellon).toHaveBeenCalledWith(
      'Pabellón Norte',
      'Calle Mayor, 1',
      [{ nombre: 'Pista única', balonesV4000: 0, balonesV5000: 0 }],
      true,
      null,
      null
    )
  })
})

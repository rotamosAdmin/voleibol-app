import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import PestanaPatrocinadores from '@/app/admin/ajustes/patrocinadores/PestanaPatrocinadores'
import type { Patrocinador } from '@/lib/patrocinadores'

// Feature #812 (mockup public/Mocks/ads/Ajustes_Patrocinadores_Desktop.png):
// lista de patrocinadores con «Activo», lápiz (modal de alta/edición) y ⋮
// (subir, bajar, eliminar con confirmación). Las Server Actions se simulan.

const acciones = {
  guardarPatrocinador: vi.fn(),
  cambiarActivoPatrocinador: vi.fn(),
  moverPatrocinador: vi.fn(),
  eliminarPatrocinador: vi.fn(),
  cambiarOrdenAleatorioPatrocinadores: vi.fn(),
}
vi.mock('@/app/admin/ajustes/patrocinadores/actions', () => ({
  guardarPatrocinador: (...args: unknown[]) => acciones.guardarPatrocinador(...args),
  cambiarActivoPatrocinador: (...args: unknown[]) => acciones.cambiarActivoPatrocinador(...args),
  moverPatrocinador: (...args: unknown[]) => acciones.moverPatrocinador(...args),
  eliminarPatrocinador: (...args: unknown[]) => acciones.eliminarPatrocinador(...args),
  cambiarOrdenAleatorioPatrocinadores: (...args: unknown[]) => acciones.cambiarOrdenAleatorioPatrocinadores(...args),
}))

function patrocinador(datos: Partial<Patrocinador> & Pick<Patrocinador, 'id' | 'nombre' | 'orden'>): Patrocinador {
  return {
    logoUrl: `https://ejemplo.es/${datos.id}.png`,
    web: 'https://www.ejemplo.es',
    descripcion: null,
    direccion: null,
    personaContacto: null,
    email: null,
    telefono: null,
    destinoLogo: 'web',
    accionContacto: 'web',
    activo: true,
    ...datos,
  }
}

const GLOBALSPORT = patrocinador({
  id: '00000000-0000-0000-0000-000000000001',
  nombre: 'GlobalSport',
  orden: 1,
  descripcion: 'Material deportivo y equipamiento',
  direccion: 'C/ Deporte, 12 - Collado Villalba',
  telefono: '918 123 456',
  email: 'info@globalsport.es',
  web: 'https://www.globalsport.es',
})
const MAHOU = patrocinador({ id: '00000000-0000-0000-0000-000000000002', nombre: 'Mahou', orden: 2, web: 'https://www.mahou.es' })

beforeEach(() => {
  Object.values(acciones).forEach((accion) => accion.mockReset())
})

describe('PestanaPatrocinadores', () => {
  it('pinta cada patrocinador como el mockup: logo, nombre, descripción, contacto y acciones', () => {
    render(<PestanaPatrocinadores patrocinadores={[GLOBALSPORT, MAHOU]} ordenAleatorio={false} />)

    expect(screen.getByRole('heading', { name: 'Patrocinadores' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Añadir patrocinador/ })).toBeInTheDocument()
    const filas = screen.getAllByRole('listitem').filter((li) => li.querySelector('img'))
    expect(filas).toHaveLength(2)
    const primera = within(filas[0])
    expect(primera.getByRole('img', { name: 'Logotipo de GlobalSport' })).toHaveAttribute('src', GLOBALSPORT.logoUrl)
    expect(primera.getByText('Material deportivo y equipamiento')).toBeInTheDocument()
    expect(primera.getByText('C/ Deporte, 12 - Collado Villalba')).toBeInTheDocument()
    expect(primera.getByText('918 123 456')).toBeInTheDocument()
    expect(primera.getByText('info@globalsport.es')).toBeInTheDocument()
    expect(primera.getByText('www.globalsport.es')).toBeInTheDocument()
    expect(primera.getByRole('switch', { name: 'Activo: GlobalSport' })).toHaveAttribute('aria-checked', 'true')
    expect(primera.getByRole('button', { name: 'Editar GlobalSport' })).toBeInTheDocument()
  })

  it('sin patrocinadores muestra el EmptyState con «Añadir patrocinador»', () => {
    render(<PestanaPatrocinadores patrocinadores={[]} ordenAleatorio={false} />)

    expect(screen.getByText('Sin patrocinadores')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('el interruptor desactiva al momento y muestra el mensaje', async () => {
    acciones.cambiarActivoPatrocinador.mockResolvedValue({ ok: true, patrocinadores: [{ ...GLOBALSPORT, activo: false }, MAHOU] })
    render(<PestanaPatrocinadores patrocinadores={[GLOBALSPORT, MAHOU]} ordenAleatorio={false} />)

    fireEvent.click(screen.getByRole('switch', { name: 'Activo: GlobalSport' }))

    expect(acciones.cambiarActivoPatrocinador).toHaveBeenCalledWith(GLOBALSPORT.id, false)
    expect(await screen.findByRole('status')).toHaveTextContent('GlobalSport desactivado.')
    expect(screen.getByRole('switch', { name: 'Activo: GlobalSport' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText('Inactivo')).toBeInTheDocument()
  })

  it('el ⋮ ofrece Subir solo si no es el primero y Bajar solo si no es el último', async () => {
    acciones.moverPatrocinador.mockResolvedValue({ ok: true, patrocinadores: [MAHOU, GLOBALSPORT] })
    render(<PestanaPatrocinadores patrocinadores={[GLOBALSPORT, MAHOU]} ordenAleatorio={false} />)

    fireEvent.click(screen.getByRole('button', { name: 'Más opciones de GlobalSport' }))
    expect(screen.queryByRole('menuitem', { name: 'Subir' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Bajar' }))

    expect(acciones.moverPatrocinador).toHaveBeenCalledWith(GLOBALSPORT.id, 'bajar')
    await waitFor(() =>
      expect(screen.getAllByRole('img', { name: /^Logotipo de/ }).map((img) => img.getAttribute('alt'))).toEqual(['Logotipo de Mahou', 'Logotipo de GlobalSport'])
    )
  })

  it('eliminar pide confirmación', async () => {
    acciones.eliminarPatrocinador.mockResolvedValue({ ok: true, patrocinadores: [MAHOU] })
    render(<PestanaPatrocinadores patrocinadores={[GLOBALSPORT, MAHOU]} ordenAleatorio={false} />)

    fireEvent.click(screen.getByRole('button', { name: 'Más opciones de GlobalSport' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Eliminar' }))
    expect(acciones.eliminarPatrocinador).not.toHaveBeenCalled()
    const dialogo = screen.getByRole('dialog')
    expect(dialogo).toHaveTextContent('¿Eliminar a GlobalSport?')
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Eliminar' }))

    expect(acciones.eliminarPatrocinador).toHaveBeenCalledWith(GLOBALSPORT.id)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByText('Material deportivo y equipamiento')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('GlobalSport eliminado.')
  })

  it('el alta marca obligatorios y no envía sin logotipo ni con datos no válidos', () => {
    render(<PestanaPatrocinadores patrocinadores={[]} ordenAleatorio={false} />)

    fireEvent.click(screen.getAllByRole('button', { name: /Añadir patrocinador/ })[0])
    const dialogo = within(screen.getByRole('dialog'))
    expect(dialogo.getByLabelText('Nombre *')).toBeInTheDocument()
    expect(dialogo.getByLabelText('Web *')).toBeInTheDocument()
    expect(dialogo.getByLabelText('Email (opcional)')).toBeInTheDocument()
    expect(dialogo.getByLabelText('Persona de contacto (opcional)')).toBeInTheDocument()

    fireEvent.change(dialogo.getByLabelText('Email (opcional)'), { target: { value: 'mal' } })
    fireEvent.click(dialogo.getByRole('button', { name: 'Guardar' }))

    expect(acciones.guardarPatrocinador).not.toHaveBeenCalled()
    expect(dialogo.getByText('El logotipo es obligatorio.')).toBeInTheDocument()
    expect(dialogo.getAllByText('Este campo es obligatorio.')).toHaveLength(2)
    expect(dialogo.getByText('Email no válido.')).toBeInTheDocument()
  })

  it('editar sin cambiar el logotipo envía los datos y actualiza la fila', async () => {
    acciones.guardarPatrocinador.mockResolvedValue({ ok: true, patrocinadores: [{ ...MAHOU, descripcion: 'Cerveza oficial del club' }] })
    render(<PestanaPatrocinadores patrocinadores={[MAHOU]} ordenAleatorio={false} />)

    fireEvent.click(screen.getByRole('button', { name: 'Editar Mahou' }))
    const dialogo = within(screen.getByRole('dialog'))
    fireEvent.change(dialogo.getByLabelText('Descripción (opcional)'), { target: { value: 'Cerveza oficial del club' } })
    fireEvent.click(dialogo.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(acciones.guardarPatrocinador).toHaveBeenCalledTimes(1))
    const [id, formData] = acciones.guardarPatrocinador.mock.calls[0] as [string, FormData]
    expect(id).toBe(MAHOU.id)
    expect(formData.get('logo')).toBeNull()
    expect(JSON.parse(String(formData.get('datos')))).toMatchObject({ nombre: 'Mahou', descripcion: 'Cerveza oficial del club' })
    expect(await screen.findByText('Cerveza oficial del club')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Patrocinador actualizado.')
  })

  it('muestra el error del servidor', async () => {
    acciones.cambiarActivoPatrocinador.mockResolvedValue({ ok: false, error: 'No tienes permiso para gestionar los patrocinadores.' })
    render(<PestanaPatrocinadores patrocinadores={[MAHOU]} ordenAleatorio={false} />)

    fireEvent.click(screen.getByRole('switch', { name: 'Activo: Mahou' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No tienes permiso para gestionar los patrocinadores.')
    expect(screen.getByRole('switch', { name: 'Activo: Mahou' })).toHaveAttribute('aria-checked', 'true')
  })

  it('«Orden aleatorio» (feature #819) se activa al momento y explica qué cambia', async () => {
    acciones.cambiarOrdenAleatorioPatrocinadores.mockResolvedValue({ ok: true, ordenAleatorio: true })
    render(<PestanaPatrocinadores patrocinadores={[GLOBALSPORT, MAHOU]} ordenAleatorio={false} />)

    const interruptor = screen.getByRole('switch', { name: 'Orden aleatorio' })
    expect(interruptor).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText('Se muestran en el orden de esta lista.')).toBeInTheDocument()

    fireEvent.click(interruptor)

    expect(acciones.cambiarOrdenAleatorioPatrocinadores).toHaveBeenCalledWith(true)
    expect(await screen.findByRole('status')).toHaveTextContent('Orden aleatorio activado.')
    expect(screen.getByRole('switch', { name: 'Orden aleatorio' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('Se muestran en un orden distinto cada vez que se carga la página.')).toBeInTheDocument()
    // La lista de Ajustes no se baraja.
    expect(screen.getAllByRole('img', { name: /^Logotipo de/ }).map((img) => img.getAttribute('alt'))).toEqual(['Logotipo de GlobalSport', 'Logotipo de Mahou'])
  })

  it('«Orden aleatorio» muestra el error del servidor y no cambia', async () => {
    acciones.cambiarOrdenAleatorioPatrocinadores.mockResolvedValue({ ok: false, error: 'No tienes permiso para gestionar los patrocinadores.' })
    render(<PestanaPatrocinadores patrocinadores={[MAHOU]} ordenAleatorio />)

    fireEvent.click(screen.getByRole('switch', { name: 'Orden aleatorio' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No tienes permiso para gestionar los patrocinadores.')
    expect(screen.getByRole('switch', { name: 'Orden aleatorio' })).toHaveAttribute('aria-checked', 'true')
  })

  it('sin patrocinadores no aparece «Orden aleatorio»', () => {
    render(<PestanaPatrocinadores patrocinadores={[]} ordenAleatorio={false} />)

    expect(screen.queryByRole('switch', { name: 'Orden aleatorio' })).not.toBeInTheDocument()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ChecklistPabellon from '@/app/admin/pabellones/ChecklistPabellon'
import AvisoCierresPendientes from '@/components/pabellones/AvisoCierresPendientes'
import { cargarCierresPabellon, eliminarItemChecklist, guardarItemChecklist, moverItemChecklist } from '@/app/admin/pabellones/checklistActions'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }))

vi.mock('@/app/admin/pabellones/checklistActions', () => ({
  guardarItemChecklist: vi.fn(),
  eliminarItemChecklist: vi.fn(),
  moverItemChecklist: vi.fn(),
  cargarCierresPabellon: vi.fn(),
}))

vi.mock('@/app/entrenador/cierre-pabellon/actions', () => ({
  cargarChecklistCierre: vi.fn().mockResolvedValue({ ok: false, error: 'x' }),
  completarChecklistCierre: vi.fn(),
  reasignarChecklistCierre: vi.fn(),
  subirFotoChecklist: vi.fn(),
}))

const ITEMS = [
  { id: 'i1', texto: 'Puerta cerrada', requiereFoto: true, orden: 1 },
  { id: 'i2', texto: 'Luces apagadas', requiereFoto: false, orden: 2 },
]

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(guardarItemChecklist).mockResolvedValue({ ok: true })
  vi.mocked(eliminarItemChecklist).mockResolvedValue({ ok: true })
  vi.mocked(moverItemChecklist).mockResolvedValue({ ok: true })
})

describe('ChecklistPabellon (feature #450)', () => {
  it('sin elementos explica que el pabellón no pide checklist', () => {
    render(<ChecklistPabellon pabellonId="pab" pabellonNombre="Benlliure" items={[]} soloLectura={false} />)
    expect(screen.getByText(/no tiene checklist de cierre/i)).toBeInTheDocument()
  })

  it('añade un elemento que pide foto', async () => {
    const usuario = userEvent.setup()
    render(<ChecklistPabellon pabellonId="pab" pabellonNombre="Benlliure" items={ITEMS} soloLectura={false} />)

    await usuario.click(screen.getByRole('button', { name: /añadir elemento/i }))
    await usuario.type(screen.getByLabelText('Nuevo elemento'), 'Carro de balones completo')
    await usuario.click(screen.getByRole('switch', { name: 'Pedir foto' }))
    await usuario.click(screen.getByRole('button', { name: 'Añadir' }))

    await waitFor(() => expect(guardarItemChecklist).toHaveBeenCalledWith('pab', null, 'Carro de balones completo', true))
    expect(refresh).toHaveBeenCalled()
  })

  it('edita, elimina y reordena', async () => {
    const usuario = userEvent.setup()
    render(<ChecklistPabellon pabellonId="pab" pabellonNombre="Benlliure" items={ITEMS} soloLectura={false} />)

    await usuario.click(screen.getByRole('button', { name: 'Bajar «Puerta cerrada»' }))
    await waitFor(() => expect(moverItemChecklist).toHaveBeenCalledWith('pab', 'i1', 'abajo'))
    expect(screen.getByRole('button', { name: 'Subir «Puerta cerrada»' })).toBeDisabled()

    await usuario.click(screen.getByRole('button', { name: 'Eliminar «Luces apagadas»' }))
    await waitFor(() => expect(eliminarItemChecklist).toHaveBeenCalledWith('pab', 'i2'))

    await usuario.click(screen.getByRole('button', { name: 'Editar «Luces apagadas»' }))
    const campo = screen.getByLabelText('Editar elemento')
    await usuario.clear(campo)
    await usuario.type(campo, 'Todas las luces apagadas')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(guardarItemChecklist).toHaveBeenCalledWith('pab', 'i2', 'Todas las luces apagadas', false))
  })

  it('muestra el error del servidor y deja el formulario abierto', async () => {
    vi.mocked(guardarItemChecklist).mockResolvedValue({ ok: false, error: 'Solo un administrador puede hacer esto.' })
    const usuario = userEvent.setup()
    render(<ChecklistPabellon pabellonId="pab" pabellonNombre="Benlliure" items={[]} soloLectura={false} />)

    await usuario.click(screen.getByRole('button', { name: /añadir elemento/i }))
    await usuario.type(screen.getByLabelText('Nuevo elemento'), 'Algo')
    await usuario.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/solo un administrador/i)
    expect(screen.getByLabelText('Nuevo elemento')).toBeInTheDocument()
  })

  it('en solo lectura se consulta pero no se edita', () => {
    render(<ChecklistPabellon pabellonId="pab" pabellonNombre="Benlliure" items={ITEMS} soloLectura />)
    expect(screen.getByText('Puerta cerrada')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /añadir elemento/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /eliminar/i })).not.toBeInTheDocument()
  })
})

describe('AvisoCierresPendientes (feature #450)', () => {
  it('no pinta nada sin checklists pendientes', () => {
    const { container } = render(<AvisoCierresPendientes cierres={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('lista las pendientes y abre la checklist de la elegida', async () => {
    const usuario = userEvent.setup()
    render(<AvisoCierresPendientes cierres={[{ id: 'c1', pabellonNombre: 'Benlliure', fecha: '2026-10-18' }]} />)

    expect(screen.getByText(/Benlliure · 18\/10/)).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Completar' }))
    expect(await screen.findByText('Checklist de cierre')).toBeInTheDocument()
  })
})

describe('Ver cierres (feature #450)', () => {
  const DIAS = [
    {
      fecha: '2026-10-18',
      cierre: {
        id: 'c1',
        estado: 'completado' as const,
        asignadoNombre: 'Ana Principal',
        completadoPorNombre: 'Ana Principal',
        completadoEn: '2026-10-18T20:41:00.000Z',
        items: [
          { id: 'x1', texto: 'Puerta cerrada', requiereFoto: true, fotoRuta: 'cierres/p/f.jpg', fotoEn: '2026-10-18T20:40:00.000Z', fotoUrl: 'https://f/1' },
          { id: 'x2', texto: 'Luces apagadas', requiereFoto: false, fotoRuta: null, fotoEn: null, fotoUrl: null },
        ],
      },
      cerradasAutomaticamente: [],
    },
    {
      fecha: '2026-10-17',
      cierre: null,
      cerradasAutomaticamente: [{ sesionId: 's1', equipo: 'Alevín A', hora: '20:00', entrenador: 'Luis Segundo' }],
    },
  ]

  it('lista los cierres con quién, cuándo, la foto con su hora y los cerrados por el sistema', async () => {
    vi.mocked(cargarCierresPabellon).mockResolvedValue({ ok: true, dias: DIAS })
    const usuario = userEvent.setup()
    render(<ChecklistPabellon pabellonId="pab" pabellonNombre="Benlliure" items={[]} soloLectura />)

    await usuario.click(screen.getByRole('button', { name: /ver cierres/i }))

    expect(await screen.findByText(/Completada por Ana Principal · 18\/10\/2026, 22:41/)).toBeInTheDocument()
    // La foto se abre en una modal pequeña, no en otra pestaña.
    await userEvent.click(screen.getByRole('button', { name: /Foto · 18\/10\/2026, 22:40/ }))
    expect(screen.queryByRole('link', { name: /Foto/ })).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Foto de «Puerta cerrada»/ })).toHaveAttribute('src', 'https://f/1')
    expect(screen.getByText('Sin checklist')).toBeInTheDocument()
    expect(screen.getByText(/Cerrados por el sistema/)).toBeInTheDocument()
    expect(screen.getByText(/Alevín A · 20:00 · Luis Segundo/)).toBeInTheDocument()
    expect(cargarCierresPabellon).toHaveBeenCalledWith('pab')
  })

  it('una foto pedida que ya se purgó (al mes) se indica como borrada', async () => {
    const conFotoPurgada = {
      ...DIAS[0],
      cierre: {
        ...DIAS[0].cierre!,
        items: [{ id: 'x1', texto: 'Puerta cerrada', requiereFoto: true, fotoRuta: null, fotoEn: null, fotoUrl: null }],
      },
    }
    vi.mocked(cargarCierresPabellon).mockResolvedValue({ ok: true, dias: [conFotoPurgada] })
    const usuario = userEvent.setup()
    render(<ChecklistPabellon pabellonId="pab" pabellonNombre="Benlliure" items={[]} soloLectura />)

    await usuario.click(screen.getByRole('button', { name: /ver cierres/i }))

    expect(await screen.findByText('Foto borrada al mes')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Foto ·/ })).not.toBeInTheDocument()
  })

  it('sin cierres muestra el estado vacío', async () => {
    vi.mocked(cargarCierresPabellon).mockResolvedValue({ ok: true, dias: [] })
    const usuario = userEvent.setup()
    render(<ChecklistPabellon pabellonId="pab" pabellonNombre="Benlliure" items={[]} soloLectura />)
    await usuario.click(screen.getByRole('button', { name: /ver cierres/i }))
    expect(await screen.findByText('Todavía no hay cierres')).toBeInTheDocument()
  })

  it('muestra el error de carga', async () => {
    vi.mocked(cargarCierresPabellon).mockResolvedValue({ ok: false, error: 'No tienes permiso para ver los cierres.' })
    const usuario = userEvent.setup()
    render(<ChecklistPabellon pabellonId="pab" pabellonNombre="Benlliure" items={[]} soloLectura />)
    await usuario.click(screen.getByRole('button', { name: /ver cierres/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/no tienes permiso/i)
  })
})

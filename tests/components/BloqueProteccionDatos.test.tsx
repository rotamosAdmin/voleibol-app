import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BloqueProteccionDatos from '@/app/admin/personas/BloqueProteccionDatos'
import { darDeBajaPersona, reactivarPersona, suprimirPersona } from '@/app/admin/personas/actions'

const routerRefresh = vi.fn()
const routerPush = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh, push: routerPush }),
}))

vi.mock('@/app/admin/personas/actions', () => ({
  darDeBajaPersona: vi.fn(),
  reactivarPersona: vi.fn(),
  suprimirPersona: vi.fn(),
  exportarDatosPersona: vi.fn(),
}))

beforeEach(() => {
  vi.clearAllMocks()
})

function renderizar(props: Partial<Parameters<typeof BloqueProteccionDatos>[0]> = {}) {
  return render(<BloqueProteccionDatos personaId="p1" nombre="Carla Blanco" fechaBaja={null} puedeSuprimir {...props} />)
}

describe('BloqueProteccionDatos (feature #585)', () => {
  it('de alta: ofrece exportar, dar de baja y suprimir', () => {
    renderizar()
    expect(screen.getByText('De alta')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Exportar datos/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Dar de baja/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Suprimir datos/ })).toBeInTheDocument()
  })

  it('sin permiso de supresión no muestra "Suprimir datos"', () => {
    renderizar({ puedeSuprimir: false })
    expect(screen.queryByRole('button', { name: /Suprimir datos/ })).not.toBeInTheDocument()
  })

  it('de baja: muestra la fecha y ofrece reactivar', async () => {
    vi.mocked(reactivarPersona).mockResolvedValue({ ok: true })
    renderizar({ fechaBaja: '2026-10-04' })

    expect(screen.getByText('De baja desde el 04/10/2026')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Reactivar/ }))
    await userEvent.click(screen.getAllByRole('button', { name: 'Reactivar' }).at(-1)!)

    expect(reactivarPersona).toHaveBeenCalledWith('p1')
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('dar de baja se confirma en un modal', async () => {
    vi.mocked(darDeBajaPersona).mockResolvedValue({ ok: true })
    renderizar()

    await userEvent.click(screen.getByRole('button', { name: /Dar de baja/ }))
    expect(screen.getByRole('dialog', { name: 'Dar de baja' })).toBeInTheDocument()
    expect(darDeBajaPersona).not.toHaveBeenCalled()

    await userEvent.click(screen.getAllByRole('button', { name: 'Dar de baja' }).at(-1)!)
    expect(darDeBajaPersona).toHaveBeenCalledWith('p1')
  })

  it('suprimir exige escribir el nombre y después vuelve a la lista', async () => {
    vi.mocked(suprimirPersona).mockResolvedValue({ ok: true })
    renderizar()

    await userEvent.click(screen.getByRole('button', { name: /Suprimir datos/ }))
    const confirmar = screen.getByRole('button', { name: 'Suprimir definitivamente' })
    expect(confirmar).toBeDisabled()

    await userEvent.type(screen.getByLabelText('Nombre de la persona'), 'Carla Blanco')
    expect(confirmar).toBeEnabled()
    await userEvent.click(confirmar)

    expect(suprimirPersona).toHaveBeenCalledWith('p1')
    expect(routerPush).toHaveBeenCalledWith('/admin/personas')
  })

  it('muestra el motivo si la supresión se rechaza', async () => {
    vi.mocked(suprimirPersona).mockResolvedValue({ ok: false, error: 'No se puede suprimir a un administrador: quítale antes el rol' })
    renderizar()

    await userEvent.click(screen.getByRole('button', { name: /Suprimir datos/ }))
    await userEvent.type(screen.getByLabelText('Nombre de la persona'), 'Carla Blanco')
    await userEvent.click(screen.getByRole('button', { name: 'Suprimir definitivamente' }))

    expect(screen.getByRole('alert')).toHaveTextContent('No se puede suprimir a un administrador')
    expect(routerPush).not.toHaveBeenCalled()
  })
})

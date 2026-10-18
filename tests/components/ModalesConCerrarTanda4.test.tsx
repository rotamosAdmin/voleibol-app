import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import ModalAltaCompletada from '@/app/admin/personas/ModalAltaCompletada'
import ModalEditarDatosPersonales from '@/app/admin/personas/ModalEditarDatosPersonales'
import ModalContrasenaTemporal from '@/app/admin/personas/ModalContrasenaTemporal'
import SelectorPersonaExistente from '@/app/admin/personas/SelectorPersonaExistente'
import BloqueProteccionDatos from '@/app/admin/personas/BloqueProteccionDatos'
import ModalEquipoDeportista from '@/app/admin/personas/deportistas/[id]/ModalEquipoDeportista'
import ModalCrearCuentaDeportista from '@/app/admin/personas/deportistas/[id]/ModalCrearCuentaDeportista'
import { darDeBajaPersona } from '@/app/admin/personas/actions'
import { asignarEquipoDeportista } from '@/app/admin/personas/deportistas/[id]/actions'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))
vi.mock('@/app/admin/personas/actions', () => ({
  obtenerDniPersona: vi.fn(async () => ({ ok: true, dni: null })),
  actualizarDatosPersona: vi.fn(),
  darDeBajaPersona: vi.fn(),
  reactivarPersona: vi.fn(),
  suprimirPersona: vi.fn(),
  exportarDatosPersona: vi.fn(),
}))
vi.mock('@/app/admin/personas/deportistas/[id]/actions', () => ({
  asignarEquipoDeportista: vi.fn(),
  cambiarEquipoDeportista: vi.fn(),
}))

// Feature #782 (tanda 4): la `X` de esquina cierra los modales de Personas igual
// que su «Cancelar» — y, mientras guardan (Cancelar deshabilitado), no hace nada.
function pulsarX() {
  // La `X` es lo primero del panel; el propio modal puede tener además un «Cerrar».
  fireEvent.click(screen.getAllByRole('button', { name: 'Cerrar' })[0])
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Tanda 4 de la X de cerrar (#782)', () => {
  it('ModalAltaCompletada', () => {
    const onCerrar = vi.fn()
    render(<ModalAltaCompletada alta={{ nombre: 'Ana Ruiz', username: null, email: null, contrasenaTemporal: null }} onCerrar={onCerrar} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('ModalEditarDatosPersonales', async () => {
    const onCerrar = vi.fn()
    render(
      <ModalEditarDatosPersonales
        persona={{
          personaId: 'p1',
          tieneCuenta: false,
          nombrePila: 'Ana',
          primerApellido: 'Ruiz',
          segundoApellido: null,
          email: null,
          telefono: null,
          email_contacto: null,
          direccion: null,
        }}
        onCerrar={onCerrar}
        onGuardado={vi.fn()}
      />
    )
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument())
  })

  it('ModalContrasenaTemporal: cierra con la X, pero no mientras genera', async () => {
    const onCerrar = vi.fn()
    let terminar: (r: { ok: false; error: string }) => void = () => {}
    const generar = vi.fn(() => new Promise<{ ok: false; error: string }>((resolver) => (terminar = resolver)))
    const { unmount } = render(<ModalContrasenaTemporal nombre="Ana Ruiz" generar={generar} onCerrar={onCerrar} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
    unmount()

    onCerrar.mockClear()
    render(<ModalContrasenaTemporal nombre="Ana Ruiz" generar={generar} onCerrar={onCerrar} />)
    fireEvent.click(screen.getByRole('button', { name: 'Generar contraseña' }))
    await screen.findByRole('button', { name: 'Generando…' })
    pulsarX()
    expect(onCerrar).not.toHaveBeenCalled()
    terminar({ ok: false, error: 'fallo' })
  })

  it('SelectorPersonaExistente', () => {
    const onCerrar = vi.fn()
    render(<SelectorPersonaExistente personas={[]} onSeleccionar={vi.fn()} onCerrar={onCerrar} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('BloqueProteccionDatos: cierra la confirmación con la X, pero no mientras procesa', async () => {
    let terminar: (r: { ok: true }) => void = () => {}
    vi.mocked(darDeBajaPersona).mockReturnValue(new Promise((resolver) => (terminar = resolver)))
    render(<BloqueProteccionDatos personaId="p1" nombre="Carla Blanco" fechaBaja={null} puedeSuprimir />)

    fireEvent.click(screen.getByRole('button', { name: /Dar de baja/ }))
    expect(screen.getByRole('dialog', { name: 'Dar de baja' })).toBeInTheDocument()
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Dar de baja/ }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Dar de baja' }).at(-1)!)
    await waitFor(() => expect(darDeBajaPersona).toHaveBeenCalled())
    pulsarX()
    expect(screen.getByRole('dialog', { name: 'Dar de baja' })).toBeInTheDocument()
    terminar({ ok: true })
  })

  it('ModalEquipoDeportista: cierra con la X, pero no mientras guarda', async () => {
    const onCerrar = vi.fn()
    const equipos = [{ id: 'e1', nombre: 'Infantil A', categoria: 'infantil' }]
    let terminar: (r: { ok: false; error: string }) => void = () => {}
    vi.mocked(asignarEquipoDeportista).mockReturnValue(new Promise((resolver) => (terminar = resolver as typeof terminar)))
    const { unmount } = render(
      <ModalEquipoDeportista personaId="p1" nombre="Ana Ruiz" equipos={equipos} altaActual={null} onCerrar={onCerrar} onGuardado={vi.fn()} />
    )
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
    unmount()

    onCerrar.mockClear()
    render(<ModalEquipoDeportista personaId="p1" nombre="Ana Ruiz" equipos={equipos} altaActual={null} onCerrar={onCerrar} onGuardado={vi.fn()} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'e1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await screen.findByRole('button', { name: 'Guardando…' })
    pulsarX()
    expect(onCerrar).not.toHaveBeenCalled()
    terminar({ ok: false, error: 'fallo' })
  })

  it('ModalCrearCuentaDeportista', () => {
    const onCerrar = vi.fn()
    render(<ModalCrearCuentaDeportista personaId="p1" onCerrar={onCerrar} onCreada={vi.fn()} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })
})

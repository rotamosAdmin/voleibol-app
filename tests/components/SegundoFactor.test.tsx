import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioVerificarCodigo from '@/app/verificar-codigo/FormularioVerificarCodigo'
import SegundoFactorCuenta from '@/components/cuenta/SegundoFactorCuenta'
import AltaSegundoFactor from '@/components/cuenta/AltaSegundoFactor'
import BotonRestablecerContrasena from '@/app/admin/personas/BotonRestablecerContrasena'
import { cancelarSegundoFactor, verificarSegundoFactor } from '@/lib/actions/auth'
import {
  activarSegundoFactor,
  desactivarSegundoFactorPropio,
  prepararSegundoFactor,
  regenerarCodigosSegundoFactor,
} from '@/lib/actions/segundoFactor'
import { quitarSegundoFactorPersona } from '@/app/admin/personas/cuentaPersonaActions'
import { navegarConCargaCompleta } from '@/lib/navegacionCompleta'

// Techdebt #1056: el segundo paso del login, el alta y la gestión en Mi
// cuenta, y «Quitar verificación en dos pasos» de Admin › Personas.

const routerPush = vi.fn()
const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
}))
vi.mock('@/lib/actions/auth', () => ({ verificarSegundoFactor: vi.fn(), cancelarSegundoFactor: vi.fn() }))
vi.mock('@/lib/actions/segundoFactor', () => ({
  prepararSegundoFactor: vi.fn(),
  activarSegundoFactor: vi.fn(),
  regenerarCodigosSegundoFactor: vi.fn(),
  desactivarSegundoFactorPropio: vi.fn(),
}))
vi.mock('@/app/admin/personas/cuentaPersonaActions', () => ({
  quitarSegundoFactorPersona: vi.fn(),
  enviarEnlaceRestablecerContrasenaPersona: vi.fn(),
  generarContrasenaTemporalPersona: vi.fn(),
}))
vi.mock('@/lib/navegacionCompleta', () => ({ navegarConCargaCompleta: vi.fn() }))

const CODIGOS = ['aaaaa-bbbbb', 'ccccc-ddddd']

beforeEach(() => {
  vi.clearAllMocks()
})

describe('FormularioVerificarCodigo', () => {
  it('código correcto: entra en la app', async () => {
    const usuario = userEvent.setup()
    vi.mocked(verificarSegundoFactor).mockResolvedValue({ ok: true })
    render(<FormularioVerificarCodigo />)

    await usuario.type(screen.getByLabelText('Código'), '123456')
    await usuario.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(verificarSegundoFactor).toHaveBeenCalledWith('123456')
    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/'))
  })

  it('código incorrecto: lo dice y no navega', async () => {
    const usuario = userEvent.setup()
    vi.mocked(verificarSegundoFactor).mockResolvedValue({ ok: false, error: 'El código no es correcto o ya se ha usado.' })
    render(<FormularioVerificarCodigo />)

    await usuario.type(screen.getByLabelText('Código'), '000000')
    await usuario.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByText('El código no es correcto o ya se ha usado.')).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('admite un código de recuperación y deja volver al login', async () => {
    const usuario = userEvent.setup()
    render(<FormularioVerificarCodigo />)

    expect(screen.getByText(/Escribe uno de tus códigos de recuperación/)).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Volver al inicio de sesión' }))

    expect(cancelarSegundoFactor).toHaveBeenCalled()
    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/login'))
  })
})

describe('AltaSegundoFactor', () => {
  it('QR, clave, primer código y códigos de recuperación; al terminar, a la app', async () => {
    const usuario = userEvent.setup()
    vi.mocked(prepararSegundoFactor).mockResolvedValue({ ok: true, secreto: 'JBSWY3DPEHPK3PXP', qr: { tamano: 21, path: 'M0 0h1v1h-1z' } })
    vi.mocked(activarSegundoFactor).mockResolvedValue({ ok: true, codigos: CODIGOS })
    render(<AltaSegundoFactor destinoAlTerminar="/" textoTerminar="Continuar" />)

    await usuario.click(screen.getByRole('button', { name: 'Configurar' }))
    expect(await screen.findByRole('img', { name: 'Código QR para la app de autenticación' })).toBeInTheDocument()
    expect(screen.getByText('JBSW Y3DP EHPK 3PXP')).toBeInTheDocument()

    await usuario.type(screen.getByLabelText('Código'), '123456')
    await usuario.click(screen.getByRole('button', { name: 'Activar' }))

    expect(activarSegundoFactor).toHaveBeenCalledWith('123456')
    const lista = await screen.findByRole('list', { name: 'Códigos de recuperación' })
    expect(lista).toHaveTextContent('aaaaa-bbbbb')
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(navegarConCargaCompleta).toHaveBeenCalledWith('/')
  })

  it('primer código incorrecto: lo dice y sigue en el QR', async () => {
    const usuario = userEvent.setup()
    vi.mocked(prepararSegundoFactor).mockResolvedValue({ ok: true, secreto: 'JBSWY3DPEHPK3PXP', qr: { tamano: 21, path: '' } })
    vi.mocked(activarSegundoFactor).mockResolvedValue({ ok: false, error: 'El código no es correcto.' })
    render(<AltaSegundoFactor textoTerminar="Hecho" />)

    await usuario.click(screen.getByRole('button', { name: 'Configurar' }))
    await usuario.type(await screen.findByLabelText('Código'), '111111')
    await usuario.click(screen.getByRole('button', { name: 'Activar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('El código no es correcto.')
    expect(screen.getByRole('img', { name: 'Código QR para la app de autenticación' })).toBeInTheDocument()
  })
})

describe('SegundoFactorCuenta (Mi cuenta)', () => {
  it('desactivada: estado y alta', () => {
    render(<SegundoFactorCuenta estado={{ activo: false, obligatorio: false, codigosRestantes: 0 }} />)
    expect(screen.getByText('Desactivada')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Configurar' })).toBeInTheDocument()
  })

  it('activada: códigos nuevos con un código de la app', async () => {
    const usuario = userEvent.setup()
    vi.mocked(regenerarCodigosSegundoFactor).mockResolvedValue({ ok: true, codigos: CODIGOS })
    render(<SegundoFactorCuenta estado={{ activo: true, obligatorio: false, codigosRestantes: 3 }} />)

    expect(screen.getByText('Activada')).toBeInTheDocument()
    expect(screen.getByText('Te quedan 3 códigos de recuperación.')).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Códigos nuevos' }))
    await usuario.type(screen.getByLabelText('Código'), '123456')
    await usuario.click(screen.getByRole('button', { name: 'Generar' }))

    expect(regenerarCodigosSegundoFactor).toHaveBeenCalledWith('123456')
    expect(await screen.findByRole('list', { name: 'Códigos de recuperación' })).toHaveTextContent('ccccc-ddddd')
  })

  it('opcional: se puede desactivar con un código', async () => {
    const usuario = userEvent.setup()
    vi.mocked(desactivarSegundoFactorPropio).mockResolvedValue({ ok: true })
    render(<SegundoFactorCuenta estado={{ activo: true, obligatorio: false, codigosRestantes: 10 }} />)

    await usuario.click(screen.getByRole('button', { name: 'Desactivar' }))
    await usuario.type(screen.getByLabelText('Código'), '123456')
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desactivar' }))

    expect(desactivarSegundoFactorPropio).toHaveBeenCalledWith('123456')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('obligatoria para su rol: no se puede desactivar', () => {
    render(<SegundoFactorCuenta estado={{ activo: true, obligatorio: true, codigosRestantes: 10 }} />)
    expect(screen.queryByRole('button', { name: 'Desactivar' })).not.toBeInTheDocument()
    expect(screen.getByText(/Tu cuenta gestiona datos del club/)).toBeInTheDocument()
  })
})

describe('Quitar verificación en dos pasos (Admin › Personas)', () => {
  it('solo con la verificación activa, y tras confirmarlo', async () => {
    const usuario = userEvent.setup()
    vi.mocked(quitarSegundoFactorPersona).mockResolvedValue({ ok: true })
    const { rerender } = render(<BotonRestablecerContrasena personaId="p1" nombre="Ana Ortiz" tieneEmailRecuperacion />)
    expect(screen.queryByRole('button', { name: 'Quitar verificación en dos pasos' })).not.toBeInTheDocument()

    rerender(<BotonRestablecerContrasena personaId="p1" nombre="Ana Ortiz" tieneEmailRecuperacion tieneSegundoFactor />)
    await usuario.click(screen.getByRole('button', { name: 'Quitar verificación en dos pasos' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Ana Ortiz podrá entrar solo con su contraseña')
    await usuario.click(screen.getByRole('button', { name: 'Quitar' }))

    expect(quitarSegundoFactorPersona).toHaveBeenCalledWith('p1')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('si falla, el error se queda en el modal', async () => {
    const usuario = userEvent.setup()
    vi.mocked(quitarSegundoFactorPersona).mockResolvedValue({ ok: false, error: 'No tienes permiso para hacer esto.' })
    render(<BotonRestablecerContrasena personaId="p1" nombre="Ana Ortiz" tieneEmailRecuperacion tieneSegundoFactor />)

    await usuario.click(screen.getByRole('button', { name: 'Quitar verificación en dos pasos' }))
    await usuario.click(screen.getByRole('button', { name: 'Quitar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No tienes permiso para hacer esto.')
  })
})

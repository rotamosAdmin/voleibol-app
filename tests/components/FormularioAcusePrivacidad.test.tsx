import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioAcusePrivacidad from '@/app/acuse-privacidad/FormularioAcusePrivacidad'
import { registrarAcusePrivacidad } from '@/lib/actions/auth'

// Feature #578 (épica #572): pantalla obligatoria de acuse. La lógica de
// quién queda cubierto y la evidencia se prueban en
// tests/lib/acuseTextosLegales.test.ts y tests/lib/authActions.test.ts.

const routerPush = vi.fn()
const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
}))

vi.mock('@/lib/actions/auth', () => ({
  registrarAcusePrivacidad: vi.fn(),
}))

const FILAS = [
  { etiqueta: 'Responsable', valor: 'Club de prueba, CIF G00000000.' },
  { etiqueta: 'Finalidad', valor: 'Gestionar la actividad deportiva del club.' },
]

// Al terminar se navega con una carga completa (navegarConCargaCompleta), no
// con router.push: el router del cliente tenía cacheado que "/" redirige a
// esta pantalla y el push se quedaba aquí (bug reportado en la #579).
const locationAssign = vi.fn()
vi.mock('@/lib/navegacionCompleta', () => ({ navegarConCargaCompleta: (ruta: string) => locationAssign(ruta) }))

describe('FormularioAcusePrivacidad', () => {
  beforeEach(() => {
    routerPush.mockClear()
    routerRefresh.mockClear()
    locationAssign.mockClear()
    vi.mocked(registrarAcusePrivacidad).mockReset()
  })

  it('muestra la primera capa y el enlace a la política completa', () => {
    render(<FormularioAcusePrivacidad textoLegalId="t1" filas={FILAS} hijos={[]} />)

    expect(screen.getByText('Responsable')).toBeInTheDocument()
    expect(screen.getByText('Gestionar la actividad deportiva del club.')).toBeInTheDocument()
    // Feature #863: la política completa se abre en una modal.
    expect(screen.getByRole('button', { name: 'Leer la política de privacidad completa' })).toBeInTheDocument()
    expect(screen.queryByText(/en nombre de/)).not.toBeInTheDocument()
  })

  it('un tutor ve los hijos menores de 14 en cuyo nombre acusa', () => {
    render(
      <FormularioAcusePrivacidad
        textoLegalId="t1"
        filas={FILAS}
        hijos={[
          { id: 'h1', nombre: 'Ane' },
          { id: 'h2', nombre: 'Jon' },
        ]}
      />,
    )

    expect(screen.getByText(/en nombre de/)).toBeInTheDocument()
    expect(screen.getByText('Ane')).toBeInTheDocument()
    expect(screen.getByText('Jon')).toBeInTheDocument()
  })

  it('sin marcar la casilla no se puede continuar', () => {
    render(<FormularioAcusePrivacidad textoLegalId="t1" filas={FILAS} hijos={[]} />)

    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
  })

  it('al marcar la casilla y continuar registra el acuse de esa versión y entra en la app', async () => {
    const usuario = userEvent.setup()
    vi.mocked(registrarAcusePrivacidad).mockResolvedValue({ ok: true })
    render(<FormularioAcusePrivacidad textoLegalId="t1" filas={FILAS} hijos={[]} />)

    await usuario.click(screen.getByRole('checkbox', { name: 'He leído la información sobre protección de datos' }))
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }))

    expect(registrarAcusePrivacidad).toHaveBeenCalledWith('t1')
    await waitFor(() => expect(locationAssign).toHaveBeenCalledWith('/'))
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('si el texto cambió entretanto, muestra el error, desmarca la casilla y recarga', async () => {
    const usuario = userEvent.setup()
    vi.mocked(registrarAcusePrivacidad).mockResolvedValue({ ok: false, error: 'La información ha cambiado.' })
    render(<FormularioAcusePrivacidad textoLegalId="t1" filas={FILAS} hijos={[]} />)

    const casilla = screen.getByRole('checkbox', { name: 'He leído la información sobre protección de datos' })
    await usuario.click(casilla)
    await usuario.click(screen.getByRole('button', { name: 'Continuar' }))

    expect(await screen.findByText('La información ha cambiado.')).toBeInTheDocument()
    expect(casilla).not.toBeChecked()
    expect(routerRefresh).toHaveBeenCalled()
    expect(routerPush).not.toHaveBeenCalled()
    expect(locationAssign).not.toHaveBeenCalled()
  })
})

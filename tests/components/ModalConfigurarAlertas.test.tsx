import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ModalConfigurarAlertas from '@/app/admin/operaciones/ModalConfigurarAlertas'
import { guardarConfiguracionAlertas } from '@/app/admin/operaciones/actions'

vi.mock('@/app/admin/operaciones/actions', () => ({
  guardarConfiguracionAlertas: vi.fn(),
}))

const TODAS_ACTIVAS = [
  { codigo: 'entrenamiento_insuficiente', activa: true },
  { codigo: 'pagina_no_encontrada', activa: true },
  { codigo: 'invitacion_no_aceptada', activa: true },
  { codigo: 'intentos_acceso_repetidos', activa: true },
  { codigo: 'acta_irregular', activa: true },
  { codigo: 'partido_sin_resultado', activa: true },
] as const

// Feature #570: contenido del modal "Configurar alertas" de Operaciones.
describe('ModalConfigurarAlertas', () => {
  beforeEach(() => {
    vi.mocked(guardarConfiguracionAlertas).mockReset().mockResolvedValue({ ok: true })
  })

  it('una alerta sin estado guardado se muestra activa', () => {
    render(<ModalConfigurarAlertas configuracionInicial={[]} onGuardado={vi.fn()} onCancelar={vi.fn()} />)

    expect(screen.getByRole('checkbox', { name: /Entrenamiento insuficiente/i })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Página no encontrada/i })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Invitación no aceptada/i })).toBeChecked()
  })

  it('al guardar envía el estado de todas las alertas y avisa', async () => {
    const usuario = userEvent.setup()
    const onGuardado = vi.fn()
    render(<ModalConfigurarAlertas configuracionInicial={[...TODAS_ACTIVAS]} onGuardado={onGuardado} onCancelar={vi.fn()} />)

    await usuario.click(screen.getByRole('checkbox', { name: /Página no encontrada/i }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(guardarConfiguracionAlertas).toHaveBeenCalledWith([
      { codigo: 'entrenamiento_insuficiente', activa: true },
      { codigo: 'pagina_no_encontrada', activa: false },
      { codigo: 'invitacion_no_aceptada', activa: true },
      { codigo: 'intentos_acceso_repetidos', activa: true },
      { codigo: 'acta_irregular', activa: true },
      { codigo: 'partido_sin_resultado', activa: true },
    ])
    expect(onGuardado).toHaveBeenCalledWith([
      { codigo: 'entrenamiento_insuficiente', activa: true },
      { codigo: 'pagina_no_encontrada', activa: false },
      { codigo: 'invitacion_no_aceptada', activa: true },
      { codigo: 'intentos_acceso_repetidos', activa: true },
      { codigo: 'acta_irregular', activa: true },
      { codigo: 'partido_sin_resultado', activa: true },
    ])
  })

  it('cancelar no envía nada', async () => {
    const usuario = userEvent.setup()
    const onCancelar = vi.fn()
    render(<ModalConfigurarAlertas configuracionInicial={[...TODAS_ACTIVAS]} onGuardado={vi.fn()} onCancelar={onCancelar} />)

    await usuario.click(screen.getByRole('checkbox', { name: /Entrenamiento insuficiente/i }))
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(onCancelar).toHaveBeenCalled()
    expect(guardarConfiguracionAlertas).not.toHaveBeenCalled()
  })

  it('si falla, muestra el error y conserva lo marcado', async () => {
    vi.mocked(guardarConfiguracionAlertas).mockResolvedValue({ ok: false, error: 'Solo un administrador puede hacer esto.' })
    const usuario = userEvent.setup()
    const onGuardado = vi.fn()
    render(<ModalConfigurarAlertas configuracionInicial={[...TODAS_ACTIVAS]} onGuardado={onGuardado} onCancelar={vi.fn()} />)

    await usuario.click(screen.getByRole('checkbox', { name: /Página no encontrada/i }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Solo un administrador puede hacer esto.')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Página no encontrada/i })).not.toBeChecked()
    expect(onGuardado).not.toHaveBeenCalled()
  })
})

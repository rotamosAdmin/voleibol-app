import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import OperacionesExplorer, { type OperacionRow } from '@/app/admin/operaciones/OperacionesExplorer'
import { resolverOperacionesEnMasa, eliminarOperacionesEnMasa, guardarConfiguracionAlertas } from '@/app/admin/operaciones/actions'

const routerRefresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh, push: vi.fn() }),
}))

vi.mock('@/app/admin/operaciones/actions', () => ({
  resolverOperacionesEnMasa: vi.fn(),
  eliminarOperacionesEnMasa: vi.fn(),
  guardarConfiguracionAlertas: vi.fn(),
}))

// Sin relación con lo que se prueba aquí (issue #336: el enlace "Criterios
// de alerta") — se mockean para no arrastrar sus Server Actions.
vi.mock('@/app/admin/operaciones/ModalOperacion', () => ({ default: () => <p>modal-operacion</p> }))
vi.mock('@/app/admin/operaciones/ModalNuevaTarea', () => ({ default: () => <p>modal-nueva-tarea</p> }))

const OPERACION_ALERTA: OperacionRow = {
  id: 'op-1',
  tipo: 'alerta',
  estado: 'abierta',
  prioridad: null,
  areaResponsable: 'Dirección Técnica',
  responsableId: null,
  responsableNombre: null,
  creadorNombre: null,
  fechaHora: '2026-09-23T09:00:00+02:00',
  descripcion: 'Entrenamiento insuficiente esta semana: 0 de 1 sesiones',
  contexto: 'Infantil A',
  resueltaEn: null,
  resueltaPorNombre: null,
  incidenciaSubtipo: null,
  tieneFoto: false,
  fotoError: null,
}

describe('OperacionesExplorer — "Criterios de alerta" (issue #336)', () => {
  it('no muestra el enlace fuera de la pestaña Alerta', () => {
    render(<OperacionesExplorer operacionesIniciales={[OPERACION_ALERTA]} responsablesDisponibles={[]} error={null} />)

    expect(screen.queryByRole('button', { name: /Criterios de alerta/i })).not.toBeInTheDocument()
  })

  it('en la pestaña Alerta, abre y cierra el modal con los criterios', async () => {
    const usuario = userEvent.setup()
    render(<OperacionesExplorer operacionesIniciales={[OPERACION_ALERTA]} responsablesDisponibles={[]} error={null} />)

    await usuario.click(screen.getByRole('button', { name: 'Alerta' }))

    const enlace = screen.getByRole('button', { name: /Criterios de alerta/i })
    expect(enlace).toBeInTheDocument()

    await usuario.click(enlace)
    expect(screen.getByRole('dialog', { name: 'Criterios de alerta' })).toBeInTheDocument()
    expect(screen.getByText(/no ha abierto la app ese día/i)).toBeInTheDocument()

    await usuario.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('OperacionesExplorer — "Configurar alertas" (feature #570)', () => {
  it('no muestra el enlace fuera de la pestaña Alerta', () => {
    render(<OperacionesExplorer operacionesIniciales={[OPERACION_ALERTA]} responsablesDisponibles={[]} error={null} />)

    expect(screen.queryByRole('button', { name: /Configurar alertas/i })).not.toBeInTheDocument()
  })

  it('en la pestaña Alerta, abre el modal con el estado guardado de cada alerta', async () => {
    const usuario = userEvent.setup()
    render(
      <OperacionesExplorer
        operacionesIniciales={[OPERACION_ALERTA]}
        responsablesDisponibles={[]}
        error={null}
        tipoInicial="alerta"
        configuracionAlertas={[
          { codigo: 'entrenamiento_insuficiente', activa: true },
          { codigo: 'pagina_no_encontrada', activa: false },
        ]}
      />
    )

    await usuario.click(screen.getByRole('button', { name: /Configurar alertas/i }))

    const dialogo = screen.getByRole('dialog', { name: 'Configurar alertas' })
    expect(within(dialogo).getByRole('checkbox', { name: /Entrenamiento insuficiente/i })).toBeChecked()
    expect(within(dialogo).getByRole('checkbox', { name: /Página no encontrada/i })).not.toBeChecked()
  })

  it('al reabrir tras guardar muestra lo guardado, sin esperar al refresh', async () => {
    vi.mocked(guardarConfiguracionAlertas).mockResolvedValue({ ok: true })
    const usuario = userEvent.setup()
    render(<OperacionesExplorer operacionesIniciales={[OPERACION_ALERTA]} responsablesDisponibles={[]} error={null} tipoInicial="alerta" />)

    await usuario.click(screen.getByRole('button', { name: /Configurar alertas/i }))
    await usuario.click(screen.getByRole('checkbox', { name: /Página no encontrada/i }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: /Configurar alertas/i }))
    expect(screen.getByRole('checkbox', { name: /Página no encontrada/i })).not.toBeChecked()
  })
})

describe('OperacionesExplorer — pestaña inicial desde la URL (issue #381)', () => {
  it('con tipoInicial válido, abre ya filtrado por ese tipo', () => {
    render(<OperacionesExplorer operacionesIniciales={[OPERACION_ALERTA]} responsablesDisponibles={[]} error={null} tipoInicial="alerta" />)

    expect(screen.getByRole('button', { name: 'Alerta' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('con tipoInicial desconocido, cae a "Todas" sin romper', () => {
    render(<OperacionesExplorer operacionesIniciales={[OPERACION_ALERTA]} responsablesDisponibles={[]} error={null} tipoInicial="cancelacion" />)

    expect(screen.getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('OperacionesExplorer — acciones masivas (issue #567)', () => {
  const OPERACION_TAREA: OperacionRow = { ...OPERACION_ALERTA, id: 'op-2', tipo: 'tarea', descripcion: 'Revisar balones', contexto: 'Creada por Admin' }
  const OPERACION_RESUELTA: OperacionRow = { ...OPERACION_ALERTA, id: 'op-3', tipo: 'tarea', estado: 'resuelta', descripcion: 'Ya hecha' }
  const OPERACIONES = [OPERACION_ALERTA, OPERACION_TAREA, OPERACION_RESUELTA]

  beforeEach(() => {
    routerRefresh.mockReset()
    vi.mocked(resolverOperacionesEnMasa).mockReset().mockResolvedValue({ ok: true })
    vi.mocked(eliminarOperacionesEnMasa).mockReset().mockResolvedValue({ ok: true })
  })

  // La tabla (desktop) y las tarjetas (móvil) se montan a la vez y se
  // ocultan por CSS — en jsdom están las dos, la primera es la de la tabla.
  const casilla = (nombre: string) => screen.getAllByRole('checkbox', { name: nombre })[0]

  it('sin selección no muestra la barra de acciones', () => {
    render(<OperacionesExplorer operacionesIniciales={OPERACIONES} responsablesDisponibles={[]} error={null} />)
    expect(screen.queryByRole('button', { name: /Marcar resueltas/ })).not.toBeInTheDocument()
  })

  it('"Seleccionar todas" solo marca las visibles con el filtro actual, y "Marcar resueltas" actúa sobre ellas', async () => {
    const usuario = userEvent.setup()
    render(<OperacionesExplorer operacionesIniciales={OPERACIONES} responsablesDisponibles={[]} error={null} />)

    // Filtro por defecto: abiertas — la resuelta no entra.
    await usuario.click(casilla('Seleccionar todas'))
    expect(screen.getByText('2 seleccionadas')).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: /Marcar resueltas/ }))
    expect(resolverOperacionesEnMasa).toHaveBeenCalledWith(['op-1', 'op-2'])
    expect(routerRefresh).toHaveBeenCalled()
    expect(screen.queryByText('2 seleccionadas')).not.toBeInTheDocument()
  })

  it('al cambiar de pestaña, la acción ya no incluye las seleccionadas que dejan de verse', async () => {
    const usuario = userEvent.setup()
    render(<OperacionesExplorer operacionesIniciales={OPERACIONES} responsablesDisponibles={[]} error={null} />)

    await usuario.click(casilla('Seleccionar todas'))
    await usuario.click(screen.getByRole('button', { name: 'Tarea' }))
    expect(screen.getByText('1 seleccionada')).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: /Marcar resueltas/ }))
    expect(resolverOperacionesEnMasa).toHaveBeenCalledWith(['op-2'])
  })

  it('"Eliminar" pide confirmación y avisa si hay alertas; al confirmar, elimina', async () => {
    const usuario = userEvent.setup()
    render(<OperacionesExplorer operacionesIniciales={OPERACIONES} responsablesDisponibles={[]} error={null} />)

    await usuario.click(casilla('Seleccionar todas'))
    await usuario.click(screen.getByRole('button', { name: /Eliminar/ }))

    const dialogo = screen.getByRole('dialog', { name: 'Eliminar operaciones' })
    expect(within(dialogo).getByText(/¿Eliminar 2 operaciones\?/)).toBeInTheDocument()
    expect(within(dialogo).getByText(/se vuelven a generar/)).toBeInTheDocument()
    expect(eliminarOperacionesEnMasa).not.toHaveBeenCalled()

    await usuario.click(within(dialogo).getByRole('button', { name: 'Eliminar' }))
    expect(eliminarOperacionesEnMasa).toHaveBeenCalledWith(['op-1', 'op-2'])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('sin alertas en la selección no muestra el aviso; "Cancelar" no elimina nada', async () => {
    const usuario = userEvent.setup()
    render(<OperacionesExplorer operacionesIniciales={OPERACIONES} responsablesDisponibles={[]} error={null} />)

    await usuario.click(casilla('Seleccionar Revisar balones'))
    await usuario.click(screen.getByRole('button', { name: /Eliminar/ }))

    const dialogo = screen.getByRole('dialog', { name: 'Eliminar operaciones' })
    expect(within(dialogo).getByText(/¿Eliminar 1 operación\?/)).toBeInTheDocument()
    expect(within(dialogo).queryByText(/se vuelven a generar/)).not.toBeInTheDocument()

    await usuario.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    expect(eliminarOperacionesEnMasa).not.toHaveBeenCalled()
    expect(screen.getByText('1 seleccionada')).toBeInTheDocument()
  })

  it('si la acción falla, muestra el error y mantiene la selección', async () => {
    vi.mocked(resolverOperacionesEnMasa).mockResolvedValue({ ok: false, error: 'Solo un administrador puede hacer esto.' })
    const usuario = userEvent.setup()
    render(<OperacionesExplorer operacionesIniciales={OPERACIONES} responsablesDisponibles={[]} error={null} />)

    await usuario.click(casilla('Seleccionar Revisar balones'))
    await usuario.click(screen.getByRole('button', { name: /Marcar resueltas/ }))

    expect(screen.getByText('Solo un administrador puede hacer esto.')).toBeInTheDocument()
    expect(screen.getByText('1 seleccionada')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})

describe('OperacionesExplorer sin permisos de administración (feature #603, director técnico)', () => {
  it('no ofrece "Configurar alertas" ni "Eliminar", pero sí "Marcar resueltas"', async () => {
    const usuario = userEvent.setup()
    render(
      <OperacionesExplorer
        operacionesIniciales={[OPERACION_ALERTA]}
        responsablesDisponibles={[]}
        error={null}
        tipoInicial="alerta"
        puedeAdministrar={false}
      />
    )

    expect(screen.getByRole('button', { name: /Criterios de alerta/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Configurar alertas/i })).not.toBeInTheDocument()

    await usuario.click(screen.getAllByRole('checkbox', { name: 'Seleccionar todas' })[0])
    expect(screen.getByRole('button', { name: /Marcar resueltas/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Eliminar/ })).not.toBeInTheDocument()
  })
})

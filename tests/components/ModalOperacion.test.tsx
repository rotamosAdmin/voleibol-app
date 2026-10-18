import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ComponentProps } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ModalOperacion from '@/app/admin/operaciones/ModalOperacion'
import {
  reasignarOperacion,
  obtenerHistorialOperacion,
  obtenerUrlFotoIncidencia,
  actualizarEstadoIncidencia,
  actualizarEstadoOperacion,
  generarContrasenaTemporalDesdeSolicitud,
} from '@/app/admin/operaciones/actions'

// Issue #333: ModalOperacion sustituye a FilaIncidencia (antigua
// /admin/incidencias, retirada) — mismo patrón de mocks de Server Action.
vi.mock('@/app/admin/operaciones/actions', () => ({
  reasignarOperacion: vi.fn(),
  obtenerHistorialOperacion: vi.fn(),
  obtenerUrlFotoIncidencia: vi.fn(),
  actualizarEstadoIncidencia: vi.fn(),
  actualizarEstadoOperacion: vi.fn(),
  generarContrasenaTemporalDesdeSolicitud: vi.fn(),
}))
// ModalContrasenaTemporal importa sus tipos de Personas: sin este mock se
// cargaría el módulo real de Server Actions.
vi.mock('@/app/admin/personas/actions', () => ({}))

type Operacion = ComponentProps<typeof ModalOperacion>['operacion']

const OPERACION_INCIDENCIA: Operacion = {
  id: 'operacion-1',
  tipo: 'incidencia',
  estado: 'abierta',
  prioridad: null,
  areaResponsable: 'Administración',
  responsableId: null,
  responsableNombre: null,
  creadorNombre: 'Ana Ruiz',
  fechaHora: '2026-09-05T18:00:00+02:00',
  descripcion: 'Falta una red',
  contexto: 'Alevín A · Benlliure · Pista 1',
  resueltaEn: null,
  resueltaPorNombre: null,
  // 'poste' (no 'material'): evita colisionar con la opción "Material" del
  // selector de área responsable en las aserciones por texto.
  incidenciaSubtipo: 'poste',
  tieneFoto: false,
  fotoError: null,
}

const RESPONSABLES = [{ id: 'admin-1', nombre: 'admin@test.local' }]

function renderModal(operacion = OPERACION_INCIDENCIA, onCerrar = vi.fn(), onGuardado = vi.fn()) {
  const utils = render(
    <ModalOperacion operacion={operacion} responsablesDisponibles={RESPONSABLES} onCerrar={onCerrar} onGuardado={onGuardado} />
  )
  return { ...utils, onCerrar, onGuardado }
}

beforeEach(() => {
  vi.mocked(reasignarOperacion).mockReset()
  vi.mocked(actualizarEstadoIncidencia).mockReset()
  vi.mocked(actualizarEstadoOperacion).mockReset()
  vi.mocked(obtenerHistorialOperacion).mockReset().mockResolvedValue([])
  vi.mocked(obtenerUrlFotoIncidencia).mockReset().mockResolvedValue('https://ejemplo.test/firmada/foto.jpg?token=t')
})

describe('ModalOperacion — detalle', () => {
  it('muestra descripción, contexto, subtipo y estado', async () => {
    renderModal()
    expect(screen.getByText('Falta una red')).toBeInTheDocument()
    expect(screen.getByText('Alevín A · Benlliure · Pista 1')).toBeInTheDocument()
    expect(screen.getByText('Poste')).toBeInTheDocument()
    expect(screen.getByText('Abierta')).toBeInTheDocument()
    await waitFor(() => expect(obtenerHistorialOperacion).toHaveBeenCalledWith('operacion-1'))
  })
})

describe('ModalOperacion — foto', () => {
  // Techdebt #590: bucket privado — la URL firmada se pide al abrir el modal.
  it('con foto, pide la URL firmada, muestra la miniatura y al hacer clic abre la vista ampliada', async () => {
    const usuario = userEvent.setup()
    renderModal({ ...OPERACION_INCIDENCIA, tieneFoto: true })

    const miniatura = await screen.findByAltText('Foto de la operación')
    expect(obtenerUrlFotoIncidencia).toHaveBeenCalledWith('operacion-1')
    expect(miniatura).toHaveAttribute('src', 'https://ejemplo.test/firmada/foto.jpg?token=t')
    await usuario.click(screen.getByRole('button', { name: 'Ver foto en grande' }))

    expect(screen.getByAltText('Foto de la operación ampliada')).toBeInTheDocument()
  })

  it('sin foto, no pide URL ni muestra ninguna miniatura', async () => {
    renderModal({ ...OPERACION_INCIDENCIA, tieneFoto: false })

    await waitFor(() => expect(obtenerHistorialOperacion).toHaveBeenCalled())
    expect(obtenerUrlFotoIncidencia).not.toHaveBeenCalled()
    expect(screen.queryByAltText('Foto de la operación')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver foto en grande' })).not.toBeInTheDocument()
  })

  it('si no se puede firmar la URL, avisa en vez de mostrar una miniatura rota', async () => {
    vi.mocked(obtenerUrlFotoIncidencia).mockResolvedValue(null)
    renderModal({ ...OPERACION_INCIDENCIA, tieneFoto: true })

    expect(await screen.findByText('No se ha podido cargar la foto.')).toBeInTheDocument()
    expect(screen.queryByAltText('Foto de la operación')).not.toBeInTheDocument()
  })

  it('con fotoError, muestra el aviso de que la foto no llegó', () => {
    renderModal({ ...OPERACION_INCIDENCIA, fotoError: 'timeout al subir' })

    expect(screen.getByText('Quiso adjuntar una foto pero no llegó: timeout al subir')).toBeInTheDocument()
  })
})

describe('ModalOperacion — resolver (tipo incidencia)', () => {
  it('abierta: "Marcar resuelta" llama a actualizarEstadoIncidencia con "resuelta" y cierra+refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEstadoIncidencia).mockResolvedValue({ ok: true })
    const { onGuardado } = renderModal()

    await usuario.click(screen.getByRole('button', { name: 'Marcar resuelta' }))

    await waitFor(() => expect(onGuardado).toHaveBeenCalled())
    expect(actualizarEstadoIncidencia).toHaveBeenCalledWith('operacion-1', 'resuelta')
  })

  it('resuelta: "Reabrir" llama a actualizarEstadoIncidencia con "abierta"', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEstadoIncidencia).mockResolvedValue({ ok: true })
    renderModal({ ...OPERACION_INCIDENCIA, estado: 'resuelta' })

    await usuario.click(screen.getByRole('button', { name: 'Reabrir' }))

    await waitFor(() => expect(actualizarEstadoIncidencia).toHaveBeenCalledWith('operacion-1', 'abierta'))
  })

  it('con error, muestra el mensaje y no cierra el modal', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEstadoIncidencia).mockResolvedValue({ ok: false, error: 'No se ha podido actualizar: fallo de red' })
    const { onGuardado } = renderModal()

    await usuario.click(screen.getByRole('button', { name: 'Marcar resuelta' }))

    expect(await screen.findByText('No se ha podido actualizar: fallo de red')).toBeInTheDocument()
    expect(onGuardado).not.toHaveBeenCalled()
  })

})

describe('ModalOperacion — resolver (tipo alerta, issue #336)', () => {
  const OPERACION_ALERTA: Operacion = { ...OPERACION_INCIDENCIA, tipo: 'alerta', incidenciaSubtipo: null }

  it('abierta: "Marcar resuelta" llama a actualizarEstadoOperacion (no actualizarEstadoIncidencia) y cierra+refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEstadoOperacion).mockResolvedValue({ ok: true })
    const { onGuardado } = renderModal(OPERACION_ALERTA)

    await usuario.click(screen.getByRole('button', { name: 'Marcar resuelta' }))

    await waitFor(() => expect(onGuardado).toHaveBeenCalled())
    expect(actualizarEstadoOperacion).toHaveBeenCalledWith('operacion-1', 'resuelta')
    expect(actualizarEstadoIncidencia).not.toHaveBeenCalled()
  })

  it('resuelta: "Reabrir" llama a actualizarEstadoOperacion con "abierta"', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEstadoOperacion).mockResolvedValue({ ok: true })
    renderModal({ ...OPERACION_ALERTA, estado: 'resuelta' })

    await usuario.click(screen.getByRole('button', { name: 'Reabrir' }))

    await waitFor(() => expect(actualizarEstadoOperacion).toHaveBeenCalledWith('operacion-1', 'abierta'))
  })
})

describe('ModalOperacion — resolver (tipo solicitud, issue #335)', () => {
  const OPERACION_SOLICITUD: Operacion = { ...OPERACION_INCIDENCIA, tipo: 'solicitud', incidenciaSubtipo: null }

  it('abierta: "Marcar resuelta" llama a actualizarEstadoOperacion (no actualizarEstadoIncidencia) y cierra+refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEstadoOperacion).mockResolvedValue({ ok: true })
    const { onGuardado } = renderModal(OPERACION_SOLICITUD)

    await usuario.click(screen.getByRole('button', { name: 'Marcar resuelta' }))

    await waitFor(() => expect(onGuardado).toHaveBeenCalled())
    expect(actualizarEstadoOperacion).toHaveBeenCalledWith('operacion-1', 'resuelta')
    expect(actualizarEstadoIncidencia).not.toHaveBeenCalled()
  })

  it('resuelta: "Reabrir" llama a actualizarEstadoOperacion con "abierta"', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEstadoOperacion).mockResolvedValue({ ok: true })
    renderModal({ ...OPERACION_SOLICITUD, estado: 'resuelta' })

    await usuario.click(screen.getByRole('button', { name: 'Reabrir' }))

    await waitFor(() => expect(actualizarEstadoOperacion).toHaveBeenCalledWith('operacion-1', 'abierta'))
  })
})

describe('ModalOperacion — resolver (tipo tarea, issue #334)', () => {
  const OPERACION_TAREA: Operacion = { ...OPERACION_INCIDENCIA, tipo: 'tarea', incidenciaSubtipo: null }

  it('abierta: "Marcar resuelta" llama a actualizarEstadoOperacion (no actualizarEstadoIncidencia) y cierra+refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEstadoOperacion).mockResolvedValue({ ok: true })
    const { onGuardado } = renderModal(OPERACION_TAREA)

    await usuario.click(screen.getByRole('button', { name: 'Marcar resuelta' }))

    await waitFor(() => expect(onGuardado).toHaveBeenCalled())
    expect(actualizarEstadoOperacion).toHaveBeenCalledWith('operacion-1', 'resuelta')
    expect(actualizarEstadoIncidencia).not.toHaveBeenCalled()
  })

  it('resuelta: "Reabrir" llama a actualizarEstadoOperacion con "abierta"', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEstadoOperacion).mockResolvedValue({ ok: true })
    renderModal({ ...OPERACION_TAREA, estado: 'resuelta' })

    await usuario.click(screen.getByRole('button', { name: 'Reabrir' }))

    await waitFor(() => expect(actualizarEstadoOperacion).toHaveBeenCalledWith('operacion-1', 'abierta'))
  })

  it('con error, muestra el mensaje y no cierra el modal', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEstadoOperacion).mockResolvedValue({ ok: false, error: 'Solo un administrador puede hacer esto.' })
    const { onGuardado } = renderModal(OPERACION_TAREA)

    await usuario.click(screen.getByRole('button', { name: 'Marcar resuelta' }))

    expect(await screen.findByText('Solo un administrador puede hacer esto.')).toBeInTheDocument()
    expect(onGuardado).not.toHaveBeenCalled()
  })
})

describe('ModalOperacion — reasignar', () => {
  it('cambia área/responsable y "Guardar" llama a reasignarOperacion, luego cierra+refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(reasignarOperacion).mockResolvedValue({ ok: true })
    const { onGuardado } = renderModal()

    await usuario.selectOptions(screen.getByLabelText('Área responsable'), 'Material')
    await usuario.selectOptions(screen.getByLabelText('Responsable'), 'admin-1')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(onGuardado).toHaveBeenCalled())
    expect(reasignarOperacion).toHaveBeenCalledWith('operacion-1', 'Material', 'admin-1')
  })

  it('"Cancelar" llama a onCerrar sin reasignar', async () => {
    const usuario = userEvent.setup()
    const { onCerrar } = renderModal()

    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(onCerrar).toHaveBeenCalled()
    expect(reasignarOperacion).not.toHaveBeenCalled()
  })

  it('con error, muestra el mensaje y no cierra el modal', async () => {
    const usuario = userEvent.setup()
    vi.mocked(reasignarOperacion).mockResolvedValue({ ok: false, error: 'Solo un administrador puede hacer esto.' })
    const { onGuardado } = renderModal()

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Solo un administrador puede hacer esto.')).toBeInTheDocument()
    expect(onGuardado).not.toHaveBeenCalled()
  })
})

describe('ModalOperacion — historial', () => {
  it('muestra el historial de reasignaciones cargado', async () => {
    vi.mocked(obtenerHistorialOperacion).mockResolvedValue([
      {
        id: 'h1',
        areaAnterior: 'Administración',
        areaNueva: 'Material',
        responsableAnteriorNombre: null,
        responsableNuevoNombre: 'admin@test.local',
        cambiadoPorNombre: 'admin@test.local',
        fechaHora: '2026-09-05T18:10:00+02:00',
      },
    ])
    renderModal({ ...OPERACION_INCIDENCIA, incidenciaSubtipo: null })

    const historial = (await screen.findByText('Historial de reasignaciones')).closest('div')!
    expect(within(historial).getByText(/Administración/)).toBeInTheDocument()
    expect(within(historial).getByText(/Material/)).toBeInTheDocument()
    expect(within(historial).getByText(/Por admin@test.local/)).toBeInTheDocument()
  })

  it('sin historial previo, muestra el mensaje vacío', async () => {
    renderModal()

    expect(await screen.findByText('Sin reasignaciones previas.')).toBeInTheDocument()
  })
})

// Feature #646: solicitud de restablecimiento de contraseña de una cuenta sin email.
describe('ModalOperacion · solicitud de restablecimiento', () => {
  const OPERACION_RESTABLECIMIENTO: Operacion = {
    ...OPERACION_INCIDENCIA,
    tipo: 'solicitud',
    incidenciaSubtipo: null,
    contexto: 'Lucía García',
    contrasenaTemporalDisponible: true,
  }

  it('sin el permiso (contrasenaTemporalDisponible), no ofrece generar la contraseña', () => {
    renderModal({ ...OPERACION_RESTABLECIMIENTO, contrasenaTemporalDisponible: false })

    expect(screen.queryByRole('button', { name: 'Generar contraseña temporal' })).not.toBeInTheDocument()
  })

  it('genera la contraseña tras confirmar, la muestra y al cerrar refresca la bandeja', async () => {
    const usuario = userEvent.setup()
    vi.mocked(generarContrasenaTemporalDesdeSolicitud).mockResolvedValue({ ok: true, contrasena: 'abcDEF234xyz' })
    const onGuardado = vi.fn()
    renderModal(OPERACION_RESTABLECIMIENTO, vi.fn(), onGuardado)

    await usuario.click(screen.getByRole('button', { name: 'Generar contraseña temporal' }))
    expect(screen.getByText(/Lucía García/)).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Generar contraseña' }))

    expect(generarContrasenaTemporalDesdeSolicitud).toHaveBeenCalledWith(OPERACION_RESTABLECIMIENTO.id)
    expect(await screen.findByTestId('contrasena-temporal')).toHaveTextContent('abcDEF234xyz')
    await usuario.click(screen.getAllByRole('button', { name: 'Cerrar' }).at(-1)!)
    expect(onGuardado).toHaveBeenCalled()
  })

  it('Cancelar en la confirmación vuelve al detalle sin generar nada', async () => {
    const usuario = userEvent.setup()
    renderModal(OPERACION_RESTABLECIMIENTO)

    await usuario.click(screen.getByRole('button', { name: 'Generar contraseña temporal' }))
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(generarContrasenaTemporalDesdeSolicitud).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Generar contraseña temporal' })).toBeInTheDocument()
  })
})

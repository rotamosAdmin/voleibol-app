import type { ComponentProps } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PantallaSesion from '@/app/entrenador/sesion/[id]/PantallaSesion'
import { cargarChecklistCierre } from '@/app/entrenador/cierre-pabellon/actions'
import {
  actualizarBalonesRecibidos,
  actualizarBalonesPerdidos,
  reasignarSesion,
  cancelarEntrenamientoSesion,
  deshacerCancelacionSesion,
  finalizarSesion,
  type ResultadoSesion,
} from '@/app/entrenador/sesion/[id]/actions'

// Rediseño de la pantalla de sesión (issue #224, épica #72 Fase 4.4.1) y su
// corrección posterior: cabecera propia `TrainingSessionHeader` (no
// `TrainingCard`, exclusivo de Hoy), toda la pantalla en una única tarjeta
// blanca, y el bloque de "nota de hora real" desaparece del todo. Reasignar/
// cancelar/deshacer cancelación pasan de flujos inline a `Modal` (mismo
// patrón que BotonCancelarCuadrante/BotonDeshacerCuadrante de la #203), y se
// añade un campo de comentario que se envía únicamente al finalizar
// (persistido en la columna `observaciones`, ya existente pero sin usar
// hasta ahora). La lógica de negocio (Server Actions) no cambia.

const routerPush = vi.fn()
const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
}))

vi.mock('@/app/entrenador/sesion/[id]/actions', () => ({
  actualizarBalonesRecibidos: vi.fn(),
  actualizarBalonesPerdidos: vi.fn(),
  reasignarSesion: vi.fn(),
  cancelarEntrenamientoSesion: vi.fn(),
  deshacerCancelacionSesion: vi.fn(),
  finalizarSesion: vi.fn(),
}))

vi.mock('@/app/entrenador/cierre-pabellon/actions', () => ({
  cargarChecklistCierre: vi.fn(),
  completarChecklistCierre: vi.fn(),
  reasignarChecklistCierre: vi.fn(),
  subirFotoChecklist: vi.fn(),
}))

const ENTRENADORES = [
  { id: 'ent-1', nombre: 'Marta Ruiz' },
  { id: 'ent-2', nombre: 'Juan Pérez' },
  { id: 'ent-3', nombre: 'Pablo Gil' },
]

function sesionBase(overrides: Record<string, unknown> = {}) {
  return {
    id: 's1',
    fecha_hora: '2026-09-06T18:00:00+02:00',
    duracion_minutos: 90,
    balones_recibidos: 5,
    balones_perdidos: 0,
    estado: 'pendiente',
    tipo_balon: 'v4000',
    motivo_cancelacion: null,
    entrenador_asignado_id: 'ent-1',
    entrenador_real_id: 'ent-1',
    horario_planificado_id: 'hor-1',
    sesion_pareja_id: null,
    nota_horario_real: null,
    conflicto_aviso: null,
    comentario_cierre_automatico: null,
    equipos: { nombre: 'Alevín A', tipo_liga: 'federado' },
    canchas: { nombre: 'Pista 1', pabellones: { nombre: 'Benlliure' } },
    entrenador_real: null,
    entrenador_asignado: { nombre: 'Marta Ruiz' },
    ...overrides,
  }
}

const CONTEXTO_ESPERADO = {
  equipoNombre: 'Alevín A',
  pabellonNombre: 'Benlliure',
  canchaNombre: 'Pista 1',
  fechaHora: '2026-09-06T18:00:00+02:00',
  duracionMinutos: 90,
}

function renderPantalla({
  sesion = sesionBase(),
  usuarioId = 'ent-1',
  puedeCancelar = true,
  huecoLibre = false,
} = {}) {
  return render(
    <PantallaSesion
      sesion={sesion as ComponentProps<typeof PantallaSesion>['sesion']}
      entrenadores={ENTRENADORES}
      usuarioId={usuarioId}
      puedeCancelar={puedeCancelar}
      huecoLibre={huecoLibre}
    />
  )
}

describe('PantallaSesion', () => {
  beforeEach(() => {
    routerPush.mockClear()
    routerRefresh.mockClear()
    vi.mocked(actualizarBalonesRecibidos).mockReset()
    vi.mocked(actualizarBalonesPerdidos).mockReset()
    vi.mocked(reasignarSesion).mockReset()
    vi.mocked(cancelarEntrenamientoSesion).mockReset()
    vi.mocked(deshacerCancelacionSesion).mockReset()
    vi.mocked(finalizarSesion).mockReset()
  })

  it('sumar un balón recibido lo guarda como confirmado y pasa la sesión pendiente a "en_curso"', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarBalonesRecibidos).mockResolvedValue({ ok: true })
    renderPantalla()

    await usuario.click(screen.getByRole('button', { name: 'Sumar balón recibido' }))

    expect(screen.getByText('6')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('En curso')).toBeInTheDocument())
    expect(actualizarBalonesRecibidos).toHaveBeenCalledWith('s1', 6, true)
  })

  it('restar un balón perdido no baja de cero, pero igualmente guarda el valor', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarBalonesPerdidos).mockResolvedValue({ ok: true })
    renderPantalla()

    await usuario.click(screen.getByRole('button', { name: 'Restar balón perdido' }))

    expect(screen.getAllByText('0')[0]).toBeInTheDocument()
    expect(actualizarBalonesPerdidos).toHaveBeenCalledWith('s1', 0, true)
  })

  // Bugfix #887: el contador no se queda con un valor que no está guardado.
  it('si falla el guardado de los recibidos, el contador vuelve al último valor guardado', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarBalonesRecibidos)
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, error: 'No se ha podido guardar: sin conexión' })
    renderPantalla()

    await usuario.click(screen.getByRole('button', { name: 'Restar balón recibido' }))
    await waitFor(() => expect(screen.getByText('En curso')).toBeInTheDocument())
    await usuario.click(screen.getByRole('button', { name: 'Restar balón recibido' }))

    expect(await screen.findByText('No se ha podido guardar: sin conexión')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
    expect(screen.queryByText('3')).not.toBeInTheDocument()
  })

  it('si falla el guardado de los perdidos, el contador vuelve al último valor guardado', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarBalonesPerdidos).mockResolvedValue({ ok: false, error: 'No se ha podido guardar: sin conexión' })
    renderPantalla({ sesion: sesionBase({ balones_perdidos: 2 }) })

    await usuario.click(screen.getByRole('button', { name: 'Sumar balón perdido' }))

    expect(await screen.findByText('No se ha podido guardar: sin conexión')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.queryByText('3')).not.toBeInTheDocument()
  })

  it('una respuesta fallida que ya no es la última pulsación no deshace lo que se ha guardado después', async () => {
    const usuario = userEvent.setup()
    let fallarPrimera: (resultado: ResultadoSesion) => void = () => {}
    vi.mocked(actualizarBalonesRecibidos)
      .mockReturnValueOnce(new Promise<ResultadoSesion>((resolver) => (fallarPrimera = resolver)))
      .mockResolvedValueOnce({ ok: true })
    renderPantalla()

    await usuario.click(screen.getByRole('button', { name: 'Sumar balón recibido' }))
    await usuario.click(screen.getByRole('button', { name: 'Sumar balón recibido' }))
    await waitFor(() => expect(screen.getByText('En curso')).toBeInTheDocument())
    fallarPrimera({ ok: false, error: 'No se ha podido guardar: sin conexión' })

    await waitFor(() => expect(screen.getByText('7')).toBeInTheDocument())
    expect(screen.queryByText('No se ha podido guardar: sin conexión')).not.toBeInTheDocument()
  })

  it('los contadores se deshabilitan si la sesión está cancelada', () => {
    renderPantalla({ sesion: sesionBase({ estado: 'cancelada' }) })

    expect(screen.getByRole('button', { name: 'Sumar balón recibido' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Restar balón perdido' })).toBeDisabled()
  })

  it('los contadores se deshabilitan, con aviso, si la sesión la lleva ahora otro entrenador', () => {
    renderPantalla({
      sesion: sesionBase({ entrenador_real_id: 'ent-2', entrenador_real: { nombre: 'Juan Pérez' } }),
      usuarioId: 'ent-1',
    })

    expect(screen.getByRole('button', { name: 'Sumar balón recibido' })).toBeDisabled()
    expect(screen.getByText(/Este entrenamiento lo lleva ahora Juan Pérez/)).toBeInTheDocument()
  })

  it('muestra el entrenador principal en la cabecera cuando no hay sustitución', () => {
    renderPantalla()

    expect(screen.getByText('Entrenador principal: Marta Ruiz')).toBeInTheDocument()
  })

  it('reasignación, camino feliz: abre el modal, llama a reasignarSesion y muestra a quien sustituye', async () => {
    const usuario = userEvent.setup()
    vi.mocked(reasignarSesion).mockResolvedValue({ ok: true })
    renderPantalla()

    await usuario.click(screen.getByRole('button', { name: /Reasignar/ }))
    await usuario.selectOptions(screen.getByRole('combobox'), 'ent-2')
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(screen.getByText('Sustituido por: Juan Pérez')).toBeInTheDocument())
    expect(reasignarSesion).toHaveBeenCalledWith('s1', 'ent-2', null)
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('reasignación: si al reasignar a un tercero el usuario deja de tener acceso, redirige a /entrenador', async () => {
    const usuario = userEvent.setup()
    vi.mocked(reasignarSesion).mockResolvedValue({ ok: true })
    renderPantalla({
      sesion: sesionBase({ entrenador_real_id: 'ent-2', entrenador_real: { nombre: 'Juan Pérez' } }),
      usuarioId: 'ent-2',
    })

    await usuario.click(screen.getByRole('button', { name: /Reasignar/ }))
    await usuario.selectOptions(screen.getByRole('combobox'), 'ent-3')
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/entrenador'))
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('deshacer reasignación: vuelve al entrenador asignado originalmente', async () => {
    const usuario = userEvent.setup()
    vi.mocked(reasignarSesion).mockResolvedValue({ ok: true })
    renderPantalla({
      sesion: sesionBase({ entrenador_real_id: 'ent-2', entrenador_real: { nombre: 'Juan Pérez' } }),
      usuarioId: 'ent-1',
    })

    await usuario.click(screen.getByRole('button', { name: 'Deshacer reasignación' }))

    await waitFor(() => expect(screen.queryByText(/Sustituido por/)).not.toBeInTheDocument())
    expect(reasignarSesion).toHaveBeenCalledWith('s1', 'ent-1', null)
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('cancelar entrenamiento: exige motivo y llama a cancelarEntrenamientoSesion con el contexto', async () => {
    const usuario = userEvent.setup()
    vi.mocked(cancelarEntrenamientoSesion).mockResolvedValue({ ok: true })
    renderPantalla()

    await usuario.click(screen.getByRole('button', { name: 'Cancelar entrenamiento' }))
    expect(screen.getByRole('button', { name: 'OK' })).toBeDisabled()
    await usuario.selectOptions(screen.getByRole('combobox'), 'faltan_jugadores')
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(screen.getByText('Cancelado')).toBeInTheDocument())
    expect(cancelarEntrenamientoSesion).toHaveBeenCalledWith('s1', 'faltan_jugadores', CONTEXTO_ESPERADO, null)
  })

  it('cancelar entrenamiento: si la Server Action falla, muestra el error', async () => {
    const usuario = userEvent.setup()
    vi.mocked(cancelarEntrenamientoSesion).mockResolvedValue({
      ok: false,
      error: 'No se ha podido cancelar: la sesión ya está cancelada',
    })
    renderPantalla()

    await usuario.click(screen.getByRole('button', { name: 'Cancelar entrenamiento' }))
    await usuario.selectOptions(screen.getByRole('combobox'), 'faltan_jugadores')
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    expect(await screen.findByText(/la sesión ya está cancelada/)).toBeInTheDocument()
    expect(screen.queryByText('Cancelado')).not.toBeInTheDocument()
  })

  it('deshacer cancelación: exige motivo, llama a deshacerCancelacionSesion con el contexto y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(deshacerCancelacionSesion).mockResolvedValue({ ok: true })
    renderPantalla({
      sesion: sesionBase({ estado: 'cancelada', motivo_cancelacion: 'faltan_jugadores' }),
      huecoLibre: true,
    })

    await usuario.click(screen.getByRole('button', { name: 'Deshacer cancelación' }))
    expect(screen.getByRole('button', { name: 'OK' })).toBeDisabled()
    await usuario.selectOptions(screen.getByRole('combobox'), 'cancelado_por_error')
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(deshacerCancelacionSesion).toHaveBeenCalledWith('s1', 'cancelado_por_error', CONTEXTO_ESPERADO, null)
  })

  it('deshacer cancelación: no se ofrece si el hueco ya ha sido ocupado por otro entrenamiento', () => {
    renderPantalla({
      sesion: sesionBase({ estado: 'cancelada', motivo_cancelacion: 'faltan_jugadores' }),
      huecoLibre: false,
    })

    expect(screen.queryByRole('button', { name: 'Deshacer cancelación' })).not.toBeInTheDocument()
    expect(screen.getByText(/Otro entrenador ya ha ocupado este hueco\./)).toBeInTheDocument()
  })

  it('finalizar entrenamiento: guarda el estado, envía el comentario y redirige a la lista de hoy', async () => {
    const usuario = userEvent.setup()
    vi.mocked(finalizarSesion).mockResolvedValue({ ok: true })
    renderPantalla({ sesion: sesionBase({ estado: 'en_curso' }) })

    await usuario.type(
      screen.getByPlaceholderText('Añadir un comentario sobre el entrenamiento…'),
      'Buen entrenamiento'
    )
    await usuario.click(screen.getByRole('button', { name: /Finalizar entrenamiento/ }))

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/entrenador'))
    expect(routerRefresh).toHaveBeenCalled()
    expect(finalizarSesion).toHaveBeenCalledWith('s1', 'Buen entrenamiento', null)
  })

  it('finalizar entrenamiento: sin comentario, envía null', async () => {
    const usuario = userEvent.setup()
    vi.mocked(finalizarSesion).mockResolvedValue({ ok: true })
    renderPantalla({ sesion: sesionBase({ estado: 'en_curso' }) })

    await usuario.click(screen.getByRole('button', { name: /Finalizar entrenamiento/ }))

    await waitFor(() => expect(finalizarSesion).toHaveBeenCalledWith('s1', null, null))
  })

  it('finalizar entrenamiento: si falla, muestra el error y no redirige', async () => {
    const usuario = userEvent.setup()
    vi.mocked(finalizarSesion).mockResolvedValue({ ok: false, error: 'No se ha podido finalizar: fallo de red' })
    renderPantalla({ sesion: sesionBase({ estado: 'en_curso' }) })

    await usuario.click(screen.getByRole('button', { name: /Finalizar entrenamiento/ }))

    expect(await screen.findByText(/fallo de red/)).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('muestra el comentario de cierre automático cuando la sesión la finalizó el sistema, no el entrenador (issue #32)', () => {
    renderPantalla({
      sesion: sesionBase({
        estado: 'finalizada',
        comentario_cierre_automatico:
          'Sesión finalizada automáticamente por el sistema al superarse 60 minutos desde la hora de finalización ' +
          'sin registrarse manualmente. No se ha podido verificar la cantidad de balones que deja la sesión al acabar.',
      }),
    })

    expect(screen.getByText(/finalizada automáticamente por el sistema/)).toBeInTheDocument()
  })

  it('no muestra ningún comentario de cierre automático en una sesión finalizada normalmente por el entrenador', () => {
    renderPantalla({ sesion: sesionBase({ estado: 'finalizada', comentario_cierre_automatico: null }) })

    expect(screen.queryByText(/finalizada automáticamente/)).not.toBeInTheDocument()
  })

  it('issue #534: "Cómo llegar" abre Google Maps con la dirección del pabellón en una pestaña nueva', () => {
    renderPantalla({
      sesion: sesionBase({ canchas: { nombre: 'Pista 1', pabellones: { nombre: 'Benlliure', direccion: 'Calle Real 1, Collado Villalba' } } }),
    })

    const enlace = screen.getByRole('link', { name: 'Cómo llegar' })
    expect(enlace).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=Calle%20Real%201%2C%20Collado%20Villalba')
    expect(enlace).toHaveAttribute('target', '_blank')
  })

  it('issue #534: sin dirección guardada, "Cómo llegar" usa el nombre del pabellón', () => {
    renderPantalla()

    expect(screen.getByRole('link', { name: 'Cómo llegar' })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/search/?api=1&query=Benlliure'
    )
  })

  it('issue #534: no ofrece "Cómo llegar" en una sesión cancelada', () => {
    renderPantalla({ sesion: sesionBase({ estado: 'cancelada' }) })

    expect(screen.queryByRole('link', { name: 'Cómo llegar' })).not.toBeInTheDocument()
  })
})

describe('PantallaSesion — entrenamiento fusionado (issue #261)', () => {
  beforeEach(() => {
    routerPush.mockClear()
    routerRefresh.mockClear()
    vi.mocked(cancelarEntrenamientoSesion).mockReset()
    vi.mocked(finalizarSesion).mockReset()
    vi.mocked(reasignarSesion).mockReset()
  })

  it('cancelar, finalizar y reasignar pasan sesion_pareja_id a la Server Action para que actúen sobre las dos sesiones', async () => {
    const usuario = userEvent.setup()
    vi.mocked(finalizarSesion).mockResolvedValue({ ok: true })
    renderPantalla({ sesion: sesionBase({ estado: 'en_curso', sesion_pareja_id: 's2' }) })

    await usuario.click(screen.getByRole('button', { name: /Finalizar entrenamiento/ }))

    await waitFor(() => expect(finalizarSesion).toHaveBeenCalledWith('s1', null, 's2'))
  })

  it('cancelar un entrenamiento fusionado pasa sesion_pareja_id', async () => {
    const usuario = userEvent.setup()
    vi.mocked(cancelarEntrenamientoSesion).mockResolvedValue({ ok: true })
    renderPantalla({ sesion: sesionBase({ sesion_pareja_id: 's2' }) })

    await usuario.click(screen.getByRole('button', { name: 'Cancelar entrenamiento' }))
    await usuario.selectOptions(screen.getByRole('combobox'), 'faltan_jugadores')
    await usuario.click(screen.getByRole('button', { name: 'OK' }))

    await waitFor(() => expect(screen.getByText('Cancelado')).toBeInTheDocument())
    expect(cancelarEntrenamientoSesion).toHaveBeenCalledWith('s1', 'faltan_jugadores', CONTEXTO_ESPERADO, 's2')
  })

  // Feature #450: la última sesión del día en un pabellón con checklist de
  // cierre no se finaliza hasta completarla.
  it('finalizar entrenamiento: si el servidor pide la checklist, la abre y no navega', async () => {
    const usuario = userEvent.setup()
    vi.mocked(finalizarSesion).mockResolvedValue({ ok: false, error: 'Completa la checklist', requiereChecklist: true })
    vi.mocked(cargarChecklistCierre).mockResolvedValue({
      ok: true,
      pabellonId: 'pab',
      pabellonNombre: 'Benlliure',
      fecha: '2026-09-06',
      items: [{ id: 'i1', texto: 'Puerta cerrada', requiereFoto: false, orden: 1 }],
      companeros: [],
    })
    renderPantalla({ sesion: sesionBase({ estado: 'en_curso', sesion_pareja_id: 's2' }) })

    await usuario.click(screen.getByRole('button', { name: /Finalizar entrenamiento/ }))

    expect(await screen.findByText('Checklist de cierre')).toBeInTheDocument()
    expect(cargarChecklistCierre).toHaveBeenCalledWith({ tipo: 'sesion', id: 's1', sesionParejaId: 's2', comentario: null })
    expect(routerPush).not.toHaveBeenCalled()
    expect(screen.queryByText('Completa la checklist')).not.toBeInTheDocument()
  })
})

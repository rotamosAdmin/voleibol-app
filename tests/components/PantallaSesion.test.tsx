import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PantallaSesion from '@/app/entrenador/sesion/[id]/PantallaSesion'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'

const routerPush = vi.fn()
const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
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
    nota_horario_real: null,
    conflicto_aviso: null,
    equipos: { nombre: 'Alevín A' },
    canchas: { nombre: 'Pista 1', pabellones: { nombre: 'Benlliure' } },
    entrenador_real: null,
    ...overrides,
  }
}

function renderPantalla({
  sesion = sesionBase(),
  usuarioId = 'ent-1',
  puedeCancelar = true,
  huecoLibre = false,
} = {}) {
  return render(
    <PantallaSesion
      sesion={sesion as any}
      entrenadores={ENTRENADORES}
      usuarioId={usuarioId}
      puedeCancelar={puedeCancelar}
      huecoLibre={huecoLibre}
    />
  )
}

describe('PantallaSesion', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerPush.mockClear()
    routerRefresh.mockClear()
  })

  it('sumar un balón recibido lo guarda como confirmado y pasa la sesión pendiente a "en_curso"', async () => {
    const usuario = userEvent.setup()
    renderPantalla()
    supabase.encolarFrom({ data: null, error: null })

    await usuario.click(screen.getByRole('button', { name: 'Sumar balón recibido' }))

    expect(screen.getByText('6')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('En curso')).toBeInTheDocument())
    const payload = supabase.from.mock.results[0].value.update.mock.calls[0][0]
    expect(payload).toEqual({ balones_recibidos: 6, balones_recibidos_confirmado: true, estado: 'en_curso' })
  })

  it('restar un balón perdido no baja de cero, pero igualmente guarda el valor', async () => {
    const usuario = userEvent.setup()
    renderPantalla()
    supabase.encolarFrom({ data: null, error: null })

    await usuario.click(screen.getByRole('button', { name: 'Restar balón perdido' }))

    expect(screen.getAllByText('0')[0]).toBeInTheDocument()
    const payload = supabase.from.mock.results[0].value.update.mock.calls[0][0]
    expect(payload).toEqual({ balones_perdidos: 0, estado: 'en_curso' })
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

  it('reasignación, camino feliz: llama a reasignar_sesion y muestra a quien sustituye', async () => {
    const usuario = userEvent.setup()
    renderPantalla()
    supabase.encolarRpc({ data: null, error: null })

    await usuario.click(screen.getByRole('button', { name: 'Reasignar entrenamiento' }))
    await usuario.selectOptions(screen.getByRole('combobox'), 'ent-2')
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }))

    await waitFor(() => expect(screen.getByText('Sustituido por: Juan Pérez')).toBeInTheDocument())
    expect(supabase.rpc).toHaveBeenCalledWith('reasignar_sesion', {
      p_sesion_id: 's1',
      p_nuevo_entrenador_id: 'ent-2',
    })
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('reasignación: si al reasignar a un tercero el usuario deja de tener acceso, redirige a /entrenador', async () => {
    const usuario = userEvent.setup()
    renderPantalla({
      sesion: sesionBase({ entrenador_real_id: 'ent-2', entrenador_real: { nombre: 'Juan Pérez' } }),
      usuarioId: 'ent-2',
    })
    supabase.encolarRpc({ data: null, error: null })

    await usuario.click(screen.getByRole('button', { name: 'Cambiar sustitución' }))
    await usuario.selectOptions(screen.getByRole('combobox'), 'ent-3')
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }))

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/entrenador'))
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('deshacer reasignación: vuelve al entrenador asignado originalmente', async () => {
    const usuario = userEvent.setup()
    renderPantalla({
      sesion: sesionBase({ entrenador_real_id: 'ent-2', entrenador_real: { nombre: 'Juan Pérez' } }),
      usuarioId: 'ent-1',
    })
    supabase.encolarRpc({ data: null, error: null })

    await usuario.click(screen.getByRole('button', { name: 'Deshacer' }))

    await waitFor(() => expect(screen.queryByText(/Sustituido por/)).not.toBeInTheDocument())
    expect(supabase.rpc).toHaveBeenCalledWith('reasignar_sesion', {
      p_sesion_id: 's1',
      p_nuevo_entrenador_id: 'ent-1',
    })
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('nota de hora real: la guarda y muestra confirmación', async () => {
    const usuario = userEvent.setup()
    renderPantalla()
    supabase.encolarFrom({ data: null, error: null })

    await usuario.type(
      screen.getByPlaceholderText('Ej: empezamos a las 18:00 en vez de 20:00'),
      'Empezamos 30 min tarde'
    )
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Nota guardada.')).toBeInTheDocument()
    const payload = supabase.from.mock.results[0].value.update.mock.calls[0][0]
    expect(payload).toEqual({ nota_horario_real: 'Empezamos 30 min tarde' })
  })

  it('cancelar entrenamiento: exige motivo, llama a la RPC y avisa de conflicto resuelto y hueco liberado', async () => {
    const usuario = userEvent.setup()
    renderPantalla()
    supabase.encolarRpc({ data: [{ incidencia_id: 'inc-1' }], error: null })

    await usuario.click(screen.getByRole('button', { name: 'Cancelar este entrenamiento' }))
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeDisabled()
    await usuario.selectOptions(screen.getByRole('combobox'), 'faltan_jugadores')
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }))

    await waitFor(() => expect(screen.getByText('Cancelado')).toBeInTheDocument())
    expect(supabase.rpc).toHaveBeenCalledWith('cancelar_entrenamiento', {
      p_sesion_id: 's1',
      p_motivo: 'faltan_jugadores',
    })
    expect(fetch).toHaveBeenCalledWith(
      '/api/notificar-conflicto-resuelto',
      expect.objectContaining({ body: JSON.stringify({ incidenciaId: 'inc-1' }) })
    )
    expect(fetch).toHaveBeenCalledWith(
      '/api/notificar-hueco-liberado',
      expect.objectContaining({
        body: JSON.stringify({
          equipoNombre: 'Alevín A',
          pabellonNombre: 'Benlliure',
          canchaNombre: 'Pista 1',
          fechaHora: '2026-09-06T18:00:00+02:00',
          duracionMinutos: 90,
          motivo: 'faltan_jugadores',
        }),
      })
    )
  })

  it('cancelar entrenamiento: si la RPC falla, muestra el error y no avisa a nadie', async () => {
    const usuario = userEvent.setup()
    renderPantalla()
    supabase.encolarRpc({ data: null, error: { message: 'la sesión ya está cancelada' } })

    await usuario.click(screen.getByRole('button', { name: 'Cancelar este entrenamiento' }))
    await usuario.selectOptions(screen.getByRole('combobox'), 'faltan_jugadores')
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }))

    expect(await screen.findByText(/la sesión ya está cancelada/)).toBeInTheDocument()
    expect(screen.queryByText('Cancelado')).not.toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('deshacer cancelación: exige motivo, llama a la RPC, avisa de hueco ocupado y refresca', async () => {
    const usuario = userEvent.setup()
    renderPantalla({
      sesion: sesionBase({ estado: 'cancelada', motivo_cancelacion: 'faltan_jugadores' }),
      huecoLibre: true,
    })
    supabase.encolarRpc({ data: null, error: null })

    await usuario.click(screen.getByRole('button', { name: 'Deshacer cancelación' }))
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeDisabled()
    await usuario.selectOptions(screen.getByRole('combobox'), 'cancelado_por_error')
    await usuario.click(screen.getByRole('button', { name: 'Confirmar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(supabase.rpc).toHaveBeenCalledWith('deshacer_cancelacion_entrenamiento', {
      p_sesion_id: 's1',
      p_motivo: 'cancelado_por_error',
    })
    expect(fetch).toHaveBeenCalledWith(
      '/api/notificar-hueco-ocupado',
      expect.objectContaining({
        body: JSON.stringify({
          equipoNombre: 'Alevín A',
          pabellonNombre: 'Benlliure',
          canchaNombre: 'Pista 1',
          fechaHora: '2026-09-06T18:00:00+02:00',
          duracionMinutos: 90,
          motivo: 'cancelado_por_error',
        }),
      })
    )
  })

  it('deshacer cancelación: no se ofrece si el hueco ya ha sido ocupado por otro entrenamiento', () => {
    renderPantalla({
      sesion: sesionBase({ estado: 'cancelada', motivo_cancelacion: 'faltan_jugadores' }),
      huecoLibre: false,
    })

    expect(screen.queryByRole('button', { name: 'Deshacer cancelación' })).not.toBeInTheDocument()
    expect(screen.getByText(/Otro entrenador ya ha ocupado este hueco\./)).toBeInTheDocument()
  })

  it('finalizar entrenamiento: guarda el estado y redirige a la lista de hoy', async () => {
    const usuario = userEvent.setup()
    renderPantalla({ sesion: sesionBase({ estado: 'en_curso' }) })
    supabase.encolarFrom({ data: null, error: null })

    await usuario.click(screen.getByRole('button', { name: 'Finalizar entrenamiento' }))

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/entrenador'))
    expect(routerRefresh).toHaveBeenCalled()
    const payload = supabase.from.mock.results[0].value.update.mock.calls[0][0]
    expect(payload).toEqual({ estado: 'finalizada' })
  })

  it('finalizar entrenamiento: si falla, muestra el error y no redirige', async () => {
    const usuario = userEvent.setup()
    renderPantalla({ sesion: sesionBase({ estado: 'en_curso' }) })
    supabase.encolarFrom({ data: null, error: { message: 'fallo de red' } })

    await usuario.click(screen.getByRole('button', { name: 'Finalizar entrenamiento' }))

    expect(await screen.findByText(/fallo de red/)).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
  })
})

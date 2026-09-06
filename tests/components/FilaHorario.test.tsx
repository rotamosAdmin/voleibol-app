import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilaHorario from '@/app/admin/horarios/FilaHorario'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'
import { selectJuntoAEtiqueta } from './helpers/porEtiqueta'

// FilaHorario es la versión "vista plana" de edición/borrado de un horario
// planificado (a diferencia de FilaHorarioEquipo, en la ficha de equipo): el
// cambio de entrenador reutiliza el mismo mecanismo del bug #71/#79
// (useDecisionCambioEntrenador + ModalConflictoEntrenadorHabitual), pero
// aquí guardar() no hace ninguna comprobación de solapamiento de horario en
// cliente antes del `.update()` — a diferencia de FilaHorarioEquipo, que sí
// la hace. Estos tests fijan ese contrato tal y como está hoy.

const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

const EQUIPOS = [{ id: 'equipo-1', nombre: 'Alevín A' }]
const ENTRENADORES = [
  { id: 'ent-actual', nombre: 'Marta Ruiz' },
  { id: 'ent-nuevo', nombre: 'Pedro Gómez' },
]
const PABELLON = { id: 'pab-1', nombre: 'Benlliure', canchas: [{ id: 'cancha-1', nombre: 'Pista 1' }] }

const HORARIO = {
  id: 'horario-1',
  dia_semana: 1,
  hora_inicio: '18:00:00',
  equipo_id: 'equipo-1',
  cancha_id: 'cancha-1',
  entrenador_habitual_id: 'ent-actual',
  equipos: { nombre: 'Alevín A' },
  canchas: { nombre: 'Pista 1', pabellones: { nombre: 'Benlliure' } },
  perfiles: { nombre: 'Marta Ruiz' },
}

function renderFila() {
  return render(<FilaHorario horario={HORARIO as any} equipos={EQUIPOS} pabellones={[PABELLON]} entrenadores={ENTRENADORES} />)
}

function botonDelModal(nombre: string): HTMLElement {
  const cabecera = screen.getByText('Cambio de entrenador habitual')
  return within(cabecera.parentElement as HTMLElement).getByRole('button', { name: nombre })
}

async function entrarEnEdicionYCambiarEntrenador(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(screen.getByRole('button', { name: 'Editar' }))
  await usuario.selectOptions(selectJuntoAEtiqueta('Entrenador habitual'), 'ent-nuevo')
}

describe('FilaHorario — vista y edición', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('muestra el equipo, día/hora, pabellón·cancha y entrenador', () => {
    renderFila()
    expect(screen.getByText('Alevín A')).toBeInTheDocument()
    expect(screen.getByText(/Benlliure/)).toBeInTheDocument()
    expect(screen.getByText(/Pista 1/)).toBeInTheDocument()
    expect(screen.getByText(/Marta Ruiz/)).toBeInTheDocument()
  })

  it('"Editar" muestra los selectores prellenados con los valores actuales', async () => {
    const usuario = userEvent.setup()
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))

    expect(selectJuntoAEtiqueta('Entrenador habitual')).toHaveValue('ent-actual')
    expect(selectJuntoAEtiqueta('Día')).toHaveValue('1')
  })

  it('"Cancelar" en modo edición vuelve a la vista normal sin llamar a Supabase', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await usuario.click(screen.getByRole('button', { name: 'Editar' }))

    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument()
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('si se deja el entrenador sin seleccionar, no guarda y muestra el error', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.selectOptions(selectJuntoAEtiqueta('Entrenador habitual'), '')

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Completa todos los campos.')).toBeInTheDocument()
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('sin cambio de entrenador, guarda directamente sin pasar por la RPC de reasignación', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.selectOptions(selectJuntoAEtiqueta('Día'), '3')
    supabase.encolarFrom({ error: null }) // update

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(supabase.rpc).not.toHaveBeenCalled()
    const builder = supabase.from.mock.results[0].value
    expect(builder.update).toHaveBeenCalledWith(
      expect.objectContaining({ dia_semana: 3, entrenador_habitual_id: 'ent-actual' })
    )
    expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument()
  })
})

describe('FilaHorario — cambio de entrenador habitual', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('sin conflicto (sesión de hoy no reasignada), guarda directamente sin mostrar el modal', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await entrarEnEdicionYCambiarEntrenador(usuario)

    supabase.encolarFrom({ error: null }) // update
    supabase.encolarRpc({ data: [], error: null }) // comprobar_reasignacion: nada que decidir
    supabase.encolarRpc({ data: [], error: null }) // sincronizar: nadie a quien avisar

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(screen.queryByText('Cambio de entrenador habitual')).not.toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('si la sesión de hoy ya está reasignada a un tercero, "Cancelar" en el modal no guarda nada', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await entrarEnEdicionYCambiarEntrenador(usuario)

    supabase.encolarRpc({ data: [{ entrenador_real_nombre: 'Carlos Pérez' }], error: null }) // comprobar_reasignacion

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(/Carlos Pérez/)).toBeInTheDocument()

    await usuario.click(botonDelModal('Cancelar'))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument())
    expect(routerRefresh).not.toHaveBeenCalled()
    expect(supabase.from).not.toHaveBeenCalled() // nunca llega a guardar
    expect(supabase.rpc).toHaveBeenCalledTimes(1) // solo la comprobación
  })

  it('"Cambiar también esta sesión" guarda el horario y sincroniza la sesión de hoy, avisando al saliente', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await entrarEnEdicionYCambiarEntrenador(usuario)

    supabase.encolarRpc({ data: [{ entrenador_real_nombre: 'Carlos Pérez' }], error: null }) // comprobar_reasignacion
    supabase.encolarFrom({ error: null }) // update
    supabase.encolarRpc({
      data: [
        {
          entrenador_anterior_id: 'carlos-id',
          entrenador_nuevo_nombre: 'Pedro Gómez',
          equipo_nombre: 'Alevín A',
          pabellon_nombre: 'Benlliure',
          cancha_nombre: 'Pista 1',
          fecha_hora: '2026-09-05T18:00:00+02:00',
        },
      ],
      error: null,
    }) // sincronizar_entrenador_sesion_planificada_hoy

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))
    await screen.findByText(/Carlos Pérez/)
    await usuario.click(botonDelModal('Cambiar también esta sesión'))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    const builder = supabase.from.mock.results[0].value
    expect(builder.update).toHaveBeenCalledWith(
      expect.objectContaining({ entrenador_habitual_id: 'ent-nuevo' })
    )
    expect(supabase.rpc).toHaveBeenCalledWith(
      'sincronizar_entrenador_sesion_planificada_hoy',
      expect.objectContaining({ p_horario_id: 'horario-1', p_deshacer_reasignacion: true })
    )
    expect(fetch).toHaveBeenCalledWith(
      '/api/notificar-cambio-entrenador-sesion',
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('"Solo futuros entrenamientos" guarda sin deshacer la reasignación de hoy', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await entrarEnEdicionYCambiarEntrenador(usuario)

    supabase.encolarRpc({ data: [{ entrenador_real_nombre: 'Carlos Pérez' }], error: null })
    supabase.encolarFrom({ error: null }) // update
    supabase.encolarRpc({ data: [], error: null }) // sincronizar: nadie a quien avisar (no se deshace nada)

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))
    await screen.findByText(/Carlos Pérez/)
    await usuario.click(botonDelModal('Solo futuros entrenamientos'))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(supabase.rpc).toHaveBeenCalledWith(
      'sincronizar_entrenador_sesion_planificada_hoy',
      expect.objectContaining({ p_deshacer_reasignacion: false })
    )
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('FilaHorario — borrar', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('pide confirmación, borra vía RPC y refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    renderFila()
    supabase.encolarRpc({ data: [], error: null })

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(confirm).toHaveBeenCalled()
    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(supabase.rpc).toHaveBeenCalledWith('borrar_horario_recurrente', { p_horario_id: 'horario-1' })
  })

  it('si se cancela la confirmación, no llama a la RPC', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(supabase.rpc).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('avisa de "conflicto resuelto" por cada incidencia que la RPC deja resuelta', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    renderFila()
    supabase.encolarRpc({ data: [{ incidencia_id: 'inc-1' }, { incidencia_id: 'inc-2' }], error: null })

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(fetch).toHaveBeenCalledWith(
      '/api/notificar-conflicto-resuelto',
      expect.objectContaining({ body: JSON.stringify({ incidenciaId: 'inc-1' }) })
    )
    expect(fetch).toHaveBeenCalledWith(
      '/api/notificar-conflicto-resuelto',
      expect.objectContaining({ body: JSON.stringify({ incidenciaId: 'inc-2' }) })
    )
  })

  it('si la RPC devuelve error, lo muestra y no refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    renderFila()
    supabase.encolarRpc({ data: null, error: { message: 'tiene sesiones asociadas' } })

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(await screen.findByText('No se ha podido borrar: tiene sesiones asociadas')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})

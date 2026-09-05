import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilaHorarioEquipo from '@/app/admin/equipos/[id]/FilaHorarioEquipo'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'

// Cubre el mecanismo del bug #71 / issue #79: al cambiar el entrenador
// habitual de un horario planificado, si la sesión de HOY ya está
// reasignada manualmente a un tercero, el admin debe decidir ANTES de que
// se guarde nada (una versión anterior guardaba primero y preguntaba
// después, dejando "Cancelar" sin poder deshacer ese guardado — ver
// docs/TODO.md). Estos tests fijan ese contrato con el hook real
// (`useDecisionCambioEntrenador`) y el modal real, mockeando solo Supabase.

const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

const ENTRENADOR_ACTUAL = { id: 'ent-actual', nombre: 'Marta Ruiz' }
const ENTRENADOR_NUEVO = { id: 'ent-nuevo', nombre: 'Pedro Gómez' }
const PABELLON = { id: 'pab-1', nombre: 'Benlliure', canchas: [{ id: 'cancha-1', nombre: 'Pista 1' }] }

const HORARIO = {
  id: 'horario-1',
  dia_semana: 1,
  hora_inicio: '18:00:00',
  duracion_minutos: 90,
  cancha_id: 'cancha-1',
  entrenador_habitual_id: 'ent-actual',
}

function renderFila() {
  return render(
    <FilaHorarioEquipo
      horario={HORARIO}
      pabellones={[PABELLON]}
      entrenadores={[ENTRENADOR_ACTUAL, ENTRENADOR_NUEVO]}
      nombreCancha="Pista 1"
      nombrePabellon="Benlliure"
      nombreEntrenador="Marta Ruiz"
    />
  )
}

async function entrarEnEdicionYCambiarEntrenador(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(screen.getByRole('button', { name: 'Editar' }))
  await usuario.selectOptions(screen.getByDisplayValue('Marta Ruiz'), 'ent-nuevo')
}

function botonDelModal(nombre: string): HTMLElement {
  const cabecera = screen.getByText('Cambio de entrenador habitual')
  return within(cabecera.parentElement as HTMLElement).getByRole('button', { name: nombre })
}

describe('FilaHorarioEquipo — cambio de entrenador habitual', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('si la sesión de hoy ya está reasignada a un tercero, "Cancelar" en el modal no guarda nada', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await entrarEnEdicionYCambiarEntrenador(usuario)

    supabase.encolarFrom({ data: [], error: null }) // comprobación de solape: sin conflictos de horario
    supabase.encolarRpc({ data: [{ entrenador_real_nombre: 'Carlos Pérez' }], error: null }) // comprobar_reasignacion...

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText(/Carlos Pérez/)).toBeInTheDocument()

    await usuario.click(botonDelModal('Cancelar'))

    // Vuelve a la vista normal de la fila sin haber llamado a `.update()` ni
    // a la RPC de sincronización — "Cancelar" debe deshacer TODO, no dejar
    // guardado algo a medias.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument())
    expect(routerRefresh).not.toHaveBeenCalled()
    expect(supabase.rpc).toHaveBeenCalledTimes(1) // solo la comprobación, nunca la sincronización
    const builderDeLaComprobacion = supabase.from.mock.results[0].value
    expect(builderDeLaComprobacion.update).not.toHaveBeenCalled()
  })

  it('"Cambiar también esta sesión" guarda el horario y sincroniza la sesión de hoy, avisando al saliente', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await entrarEnEdicionYCambiarEntrenador(usuario)

    supabase.encolarFrom({ data: [], error: null }) // solape
    supabase.encolarFrom({ error: null }) // update
    supabase.encolarRpc({ data: [{ entrenador_real_nombre: 'Carlos Pérez' }], error: null }) // comprobar_reasignacion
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

    const builderDelUpdate = supabase.from.mock.results[1].value
    expect(builderDelUpdate.update).toHaveBeenCalledWith(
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

  it('sin conflicto (sesión de hoy no reasignada a un tercero), guarda directamente sin mostrar el modal', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await entrarEnEdicionYCambiarEntrenador(usuario)

    supabase.encolarFrom({ data: [], error: null }) // solape
    supabase.encolarFrom({ error: null }) // update
    supabase.encolarRpc({ data: [], error: null }) // comprobar_reasignacion: nada que decidir
    supabase.encolarRpc({ data: [], error: null }) // sincronizar: nadie a quien avisar

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(screen.queryByText('Cambio de entrenador habitual')).not.toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('FilaHorarioEquipo — borrar', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
    vi.stubGlobal('confirm', vi.fn(() => true))
  })

  it('pide confirmación, borra vía RPC y refresca', async () => {
    const usuario = userEvent.setup()
    renderFila()
    supabase.encolarRpc({ data: [], error: null })

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(confirm).toHaveBeenCalled()
    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(supabase.rpc).toHaveBeenCalledWith('borrar_horario_recurrente', { p_horario_id: 'horario-1' })
  })
})

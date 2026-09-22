import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilaHorario from '@/app/admin/horarios/FilaHorario'
import { guardarHorario, borrarHorario, dividirHorario } from '@/app/admin/horarios/actions'
import { comprobarSolapamientoHorarios } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/actions'
import {
  comprobarReasignacionSesionPlanificadaHoy,
  sincronizarEntrenadorSesionPlanificadaHoy,
} from '@/lib/actions/horarios'
import { selectJuntoAEtiqueta } from './helpers/porEtiqueta'

// FilaHorario es la versión "vista plana" de edición/borrado de un horario
// planificado (a diferencia de FilaHorarioEquipo, en la ficha de equipo): el
// cambio de entrenador reutiliza el mismo mecanismo del bug #71/#79
// (useDecisionCambioEntrenador + ModalConflictoEntrenadorHabitual). Desde el
// issue #164 sí comprueba (igual que FilaHorarioEquipo) si el propio equipo
// ya tiene otro horario a la vez en otra cancha, avisando sin bloquear —
// sigue sin comprobar, en cambio, la colisión de cancha (comportamiento
// preexistente, fuera de alcance de esa issue). Estos tests fijan ese
// contrato tal y como está hoy.
//
// Migrado a Server Action en la techdebt #118: ya no queda ninguna llamada
// directa al SDK de Supabase — se mockean app/admin/horarios/actions.ts y
// las compartidas de lib/actions/horarios.ts (usadas también por
// FilaHorarioEquipo.tsx, del módulo "equipos").

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/horarios/actions', () => ({
  guardarHorario: vi.fn(),
  borrarHorario: vi.fn(),
  dividirHorario: vi.fn(),
}))

vi.mock('@/lib/actions/horarios', () => ({
  comprobarReasignacionSesionPlanificadaHoy: vi.fn(),
  sincronizarEntrenadorSesionPlanificadaHoy: vi.fn(),
}))

// Issue #164: comprobarSolapamientoHorarios() (app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts,
// reutilizada aquí para el aviso "mismo equipo, otra cancha") es una Server
// Action real — sin mockear, llamarla desde un test de componente revienta
// con "cookies() called outside a request scope" (no hay petición real).
vi.mock('@/app/admin/temporadas/[id]/equipos/[equipoId]/actions', () => ({
  comprobarSolapamientoHorarios: vi.fn(),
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
  fusionado_con_id: null,
  equipos: { nombre: 'Alevín A', entrenador_principal_id: 'ent-actual', entrenador_secundario_id: null },
  canchas: { nombre: 'Pista 1', pabellones: { nombre: 'Benlliure' } },
  perfiles: { nombre: 'Marta Ruiz' },
}

function renderFila(props: Partial<Parameters<typeof FilaHorario>[0]> = {}) {
  return render(
    <FilaHorario
      horario={HORARIO as any}
      equipos={EQUIPOS}
      pabellones={[PABELLON]}
      entrenadores={ENTRENADORES}
      {...props}
    />
  )
}

function botonDelModal(nombre: string): HTMLElement {
  const cabecera = screen.getByText('Cambio de entrenador habitual')
  return within(cabecera.parentElement as HTMLElement).getByRole('button', { name: nombre })
}

// La fila ya tiene su propio botón "Cancelar" (sale de edición) — hay que
// acotar la búsqueda al modal de fusión para no toparse con esa ambigüedad
// (issue #259).
function botonDelModalFusion(nombre: string): HTMLElement {
  const cabecera = screen.getByText('Coincide con otro horario del equipo')
  return within(cabecera.parentElement as HTMLElement).getByRole('button', { name: nombre })
}

async function entrarEnEdicionYCambiarEntrenador(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(screen.getByRole('button', { name: 'Editar' }))
  await usuario.selectOptions(selectJuntoAEtiqueta('Entrenador habitual'), 'ent-nuevo')
}

describe('FilaHorario — vista y edición', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(guardarHorario).mockReset()
    vi.mocked(borrarHorario).mockReset()
    vi.mocked(comprobarReasignacionSesionPlanificadaHoy).mockReset()
    vi.mocked(sincronizarEntrenadorSesionPlanificadaHoy).mockReset()
    vi.mocked(comprobarSolapamientoHorarios).mockReset().mockResolvedValue({ ok: true, existentes: [] })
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

  it('"Cancelar" en modo edición vuelve a la vista normal sin llamar a la Server Action', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await usuario.click(screen.getByRole('button', { name: 'Editar' }))

    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument()
    expect(guardarHorario).not.toHaveBeenCalled()
  })

  it('si se deja el entrenador sin seleccionar, no guarda y muestra el error', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.selectOptions(selectJuntoAEtiqueta('Entrenador habitual'), '')

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Completa todos los campos.')).toBeInTheDocument()
    expect(guardarHorario).not.toHaveBeenCalled()
  })

  it('sin cambio de entrenador, guarda directamente sin pasar por la comprobación de reasignación', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.selectOptions(selectJuntoAEtiqueta('Día'), '3')
    vi.mocked(guardarHorario).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(comprobarReasignacionSesionPlanificadaHoy).not.toHaveBeenCalled()
    expect(guardarHorario).toHaveBeenCalledWith('horario-1', {
      equipoId: 'equipo-1',
      canchaId: 'cancha-1',
      diaSemana: 3,
      horaInicio: '18:00',
      entrenadorId: 'ent-actual',
      fusionarConId: null,
    })
    expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument()
  })
})

describe('FilaHorario — cambio de entrenador habitual', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(guardarHorario).mockReset()
    vi.mocked(comprobarReasignacionSesionPlanificadaHoy).mockReset()
    vi.mocked(sincronizarEntrenadorSesionPlanificadaHoy).mockReset().mockResolvedValue(undefined)
  })

  it('sin conflicto (sesión de hoy no reasignada), guarda directamente sin mostrar el modal', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await entrarEnEdicionYCambiarEntrenador(usuario)

    vi.mocked(comprobarReasignacionSesionPlanificadaHoy).mockResolvedValue([])
    vi.mocked(guardarHorario).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(screen.queryByText('Cambio de entrenador habitual')).not.toBeInTheDocument()
    expect(sincronizarEntrenadorSesionPlanificadaHoy).toHaveBeenCalledWith('horario-1', false)
  })

  it('si la sesión de hoy ya está reasignada a un tercero, "Cancelar" en el modal no guarda nada', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await entrarEnEdicionYCambiarEntrenador(usuario)

    vi.mocked(comprobarReasignacionSesionPlanificadaHoy).mockResolvedValue([
      { entrenador_real_nombre: 'Carlos Pérez' },
    ])

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(/Carlos Pérez/)).toBeInTheDocument()

    await usuario.click(botonDelModal('Cancelar'))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument())
    expect(routerRefresh).not.toHaveBeenCalled()
    expect(guardarHorario).not.toHaveBeenCalled() // nunca llega a guardar
    expect(sincronizarEntrenadorSesionPlanificadaHoy).not.toHaveBeenCalled()
  })

  it('"Cambiar también esta sesión" guarda el horario y sincroniza la sesión de hoy', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await entrarEnEdicionYCambiarEntrenador(usuario)

    vi.mocked(comprobarReasignacionSesionPlanificadaHoy).mockResolvedValue([
      { entrenador_real_nombre: 'Carlos Pérez' },
    ])
    vi.mocked(guardarHorario).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))
    await screen.findByText(/Carlos Pérez/)
    await usuario.click(botonDelModal('Cambiar también esta sesión'))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(guardarHorario).toHaveBeenCalledWith(
      'horario-1',
      expect.objectContaining({ entrenadorId: 'ent-nuevo' })
    )
    expect(sincronizarEntrenadorSesionPlanificadaHoy).toHaveBeenCalledWith('horario-1', true)
  })

  it('"Solo futuros entrenamientos" guarda sin deshacer la reasignación de hoy', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await entrarEnEdicionYCambiarEntrenador(usuario)

    vi.mocked(comprobarReasignacionSesionPlanificadaHoy).mockResolvedValue([
      { entrenador_real_nombre: 'Carlos Pérez' },
    ])
    vi.mocked(guardarHorario).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))
    await screen.findByText(/Carlos Pérez/)
    await usuario.click(botonDelModal('Solo futuros entrenamientos'))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(sincronizarEntrenadorSesionPlanificadaHoy).toHaveBeenCalledWith('horario-1', false)
  })
})

describe('FilaHorario — fusión de canchas (issue #259)', () => {
  const CONFLICTO_EQUIPO = {
    id: 'horario-pareja',
    dia_semana: 1,
    hora_inicio: '18:00:00',
    duracion_minutos: 90,
    vigente_desde: '2000-01-01',
    vigente_hasta: null,
    equipos: { nombre: 'Otro equipo' },
    motivo: 'equipo' as const,
    entrenador_habitual_id: 'ent-actual',
  }

  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(guardarHorario).mockReset().mockResolvedValue({ ok: true })
    vi.mocked(comprobarReasignacionSesionPlanificadaHoy).mockReset()
  })

  it('con exactamente un conflicto de equipo, "Es un único entrenamiento en dos pistas" guarda con fusionarConId', async () => {
    const usuario = userEvent.setup()
    vi.mocked(comprobarSolapamientoHorarios).mockReset().mockResolvedValue({ ok: true, existentes: [CONFLICTO_EQUIPO] })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))
    await screen.findByText('Coincide con otro horario del equipo')
    await usuario.click(botonDelModalFusion('Es un único entrenamiento en dos pistas'))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(guardarHorario).toHaveBeenCalledWith(
      'horario-1',
      expect.objectContaining({ fusionarConId: 'horario-pareja' })
    )
  })

  it('cancelar el modal de fusión no guarda nada', async () => {
    const usuario = userEvent.setup()
    vi.mocked(comprobarSolapamientoHorarios).mockReset().mockResolvedValue({ ok: true, existentes: [CONFLICTO_EQUIPO] })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))
    await screen.findByText('Coincide con otro horario del equipo')
    await usuario.click(botonDelModalFusion('Cancelar'))

    expect(guardarHorario).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('issue #261: si la pareja tiene otro entrenador, pregunta quién se queda antes de guardar', async () => {
    const usuario = userEvent.setup()
    vi.mocked(comprobarSolapamientoHorarios).mockReset().mockResolvedValue({
      ok: true,
      existentes: [{ ...CONFLICTO_EQUIPO, entrenador_habitual_id: 'ent-nuevo' }],
    })
    vi.mocked(comprobarReasignacionSesionPlanificadaHoy).mockResolvedValue([])
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))
    await screen.findByText('Coincide con otro horario del equipo')
    await usuario.click(botonDelModalFusion('Es un único entrenamiento en dos pistas'))

    await screen.findByText('¿Quién lleva el entrenamiento fusionado?')
    await usuario.click(screen.getByRole('button', { name: /Pedro Gómez/ }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(guardarHorario).toHaveBeenCalledWith(
      'horario-1',
      expect.objectContaining({ fusionarConId: 'horario-pareja', entrenadorId: 'ent-nuevo' })
    )
  })
})

describe('FilaHorario — par fusionado (issue #261)', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(dividirHorario).mockReset()
    vi.stubGlobal('confirm', vi.fn(() => true))
  })

  it('con horarioPareja, muestra "Pista 1 + Pista 2" y el botón Dividir', () => {
    renderFila({ horario: { ...HORARIO, fusionado_con_id: 'horario-pareja' } as any, horarioPareja: { nombreCancha: 'Pista 2' } })

    expect(screen.getByText(/Pista 1 \+ Pista 2/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dividir' })).toBeInTheDocument()
  })

  it('Dividir pide confirmación, llama a la Server Action y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(dividirHorario).mockResolvedValue({ ok: true })
    renderFila({ horario: { ...HORARIO, fusionado_con_id: 'horario-pareja' } as any, horarioPareja: { nombreCancha: 'Pista 2' } })

    await usuario.click(screen.getByRole('button', { name: 'Dividir' }))

    expect(confirm).toHaveBeenCalled()
    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(dividirHorario).toHaveBeenCalledWith('horario-1')
  })
})

describe('FilaHorario — borrar', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(borrarHorario).mockReset()
  })

  it('pide confirmación, borra vía la Server Action y refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(borrarHorario).mockResolvedValue({ ok: true })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(confirm).toHaveBeenCalled()
    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(borrarHorario).toHaveBeenCalledWith('horario-1')
  })

  it('si se cancela la confirmación, no llama a la Server Action', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(borrarHorario).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('si la Server Action devuelve error, lo muestra y no refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(borrarHorario).mockResolvedValue({
      ok: false,
      error: 'No se ha podido borrar: tiene sesiones asociadas',
    })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(await screen.findByText('No se ha podido borrar: tiene sesiones asociadas')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})

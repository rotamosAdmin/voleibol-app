import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilaHorarioEquipo from '@/app/admin/temporadas/[id]/equipos/[equipoId]/FilaHorarioEquipo'
import {
  comprobarSolapamientoHorarios,
  guardarHorarioEquipo,
  borrarHorarioEquipo,
  dividirHorarioEquipo,
} from '@/app/admin/temporadas/[id]/equipos/[equipoId]/actions'
import {
  comprobarReasignacionSesionPlanificadaHoy,
  sincronizarEntrenadorSesionPlanificadaHoy,
} from '@/lib/actions/horarios'

// Cubre el mecanismo del bug #71 / issue #79: al cambiar el entrenador
// habitual de un horario planificado, si la sesión de HOY ya está
// reasignada manualmente a un tercero, el admin debe decidir ANTES de que
// se guarde nada (una versión anterior guardaba primero y preguntaba
// después, dejando "Cancelar" sin poder deshacer ese guardado — ver
// docs/TODO.md). Estos tests fijan ese contrato con el hook real
// (`useDecisionCambioEntrenador`) y el modal real.
//
// Migrado a Server Action en la techdebt #118: ya no queda ninguna llamada
// directa al SDK de Supabase en este componente — se mockean las acciones
// de app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts y las compartidas de
// lib/actions/horarios.ts (usadas también por FilaHorario.tsx, del módulo
// "horarios", todavía sin migrar).

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/temporadas/[id]/equipos/[equipoId]/actions', () => ({
  comprobarSolapamientoHorarios: vi.fn(),
  guardarHorarioEquipo: vi.fn(),
  borrarHorarioEquipo: vi.fn(),
  dividirHorarioEquipo: vi.fn(),
}))

vi.mock('@/lib/actions/horarios', () => ({
  comprobarReasignacionSesionPlanificadaHoy: vi.fn(),
  sincronizarEntrenadorSesionPlanificadaHoy: vi.fn(),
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
  fusionado_con_id: null,
  compartido_con_id: null,
  vigente_desde: '2026-09-01',
  vigente_hasta: '2027-06-30',
}

const EQUIPO = { entrenador_principal_id: 'ent-actual', entrenador_secundario_id: null }

function renderFila(props: Partial<Parameters<typeof FilaHorarioEquipo>[0]> = {}) {
  return render(
    <FilaHorarioEquipo
      horario={HORARIO}
      equipoId="equipo-1"
      equipo={EQUIPO}
      pabellones={[PABELLON]}
      entrenadores={[ENTRENADOR_ACTUAL, ENTRENADOR_NUEVO]}
      nombreCancha="Pista 1"
      nombrePabellon="Benlliure"
      nombreEntrenador="Marta Ruiz"
      finTemporada="2027-06-30"
      {...props}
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

// La fila ya tiene su propio botón "Cancelar" (sale de edición) — hay que
// acotar la búsqueda al modal de fusión para no toparse con esa ambigüedad
// (issue #259).
function botonDelModalFusion(nombre: string): HTMLElement {
  const cabecera = screen.getByText('Coincide con otro horario del equipo')
  return within(cabecera.parentElement as HTMLElement).getByRole('button', { name: nombre })
}

describe('FilaHorarioEquipo — vigencia (feature #75)', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(comprobarSolapamientoHorarios).mockReset().mockResolvedValue({ ok: true, existentes: [] })
    vi.mocked(guardarHorarioEquipo).mockReset().mockResolvedValue({ ok: true })
  })

  it('muestra la vigencia de la fila, y avisa si el horario no tiene fecha de fin', () => {
    const { unmount } = renderFila()
    expect(screen.getByText('Del 01/09/2026 al 30/06/2027')).toBeInTheDocument()
    unmount()

    renderFila({ horario: { ...HORARIO, vigente_hasta: null } })
    expect(screen.getByText('Desde 01/09/2026 · Sin fecha de fin')).toBeInTheDocument()
  })

  it('un horario sin fecha de fin propone la de la temporada al editarlo y la guarda', async () => {
    const usuario = userEvent.setup()
    renderFila({ horario: { ...HORARIO, vigente_hasta: null } })
    await usuario.click(screen.getByRole('button', { name: 'Editar' }))

    expect(screen.getByTitle('Hasta')).toHaveValue('2027-06-30')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(guardarHorarioEquipo).toHaveBeenCalledWith(
      'horario-1',
      expect.objectContaining({ vigenteDesde: '2026-09-01', vigenteHasta: '2027-06-30' })
    )
  })

  it('no guarda una fecha de fin posterior al final de la temporada', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    fireEvent.change(screen.getByTitle('Hasta'), { target: { value: '2027-07-15' } })
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText(/final de la temporada/i)).toBeInTheDocument()
    expect(guardarHorarioEquipo).not.toHaveBeenCalled()
  })
})

describe('FilaHorarioEquipo — cambio de entrenador habitual', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(comprobarSolapamientoHorarios).mockReset().mockResolvedValue({ ok: true, existentes: [] })
    vi.mocked(guardarHorarioEquipo).mockReset()
    vi.mocked(borrarHorarioEquipo).mockReset()
    vi.mocked(comprobarReasignacionSesionPlanificadaHoy).mockReset()
    vi.mocked(sincronizarEntrenadorSesionPlanificadaHoy).mockReset().mockResolvedValue(undefined)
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

    // Vuelve a la vista normal de la fila sin haber llamado a guardar ni a
    // sincronizar — "Cancelar" debe deshacer TODO, no dejar guardado algo a
    // medias.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument())
    expect(routerRefresh).not.toHaveBeenCalled()
    expect(guardarHorarioEquipo).not.toHaveBeenCalled()
    expect(sincronizarEntrenadorSesionPlanificadaHoy).not.toHaveBeenCalled()
  })

  it('"Cambiar también esta sesión" guarda el horario y sincroniza la sesión de hoy', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await entrarEnEdicionYCambiarEntrenador(usuario)

    vi.mocked(comprobarReasignacionSesionPlanificadaHoy).mockResolvedValue([
      { entrenador_real_nombre: 'Carlos Pérez' },
    ])
    vi.mocked(guardarHorarioEquipo).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))
    await screen.findByText(/Carlos Pérez/)
    await usuario.click(botonDelModal('Cambiar también esta sesión'))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(guardarHorarioEquipo).toHaveBeenCalledWith('horario-1', {
      diaSemana: 1,
      horaInicio: '18:00',
      duracionMinutos: 90,
      canchaId: 'cancha-1',
      entrenadorId: 'ent-nuevo',
      vigenteDesde: '2026-09-01',
      vigenteHasta: '2027-06-30',
      fusionarConId: null,
      compartirConId: null,
    })
    expect(sincronizarEntrenadorSesionPlanificadaHoy).toHaveBeenCalledWith('horario-1', true)
  })

  it('sin conflicto (sesión de hoy no reasignada a un tercero), guarda directamente sin mostrar el modal', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await entrarEnEdicionYCambiarEntrenador(usuario)

    vi.mocked(comprobarReasignacionSesionPlanificadaHoy).mockResolvedValue([])
    vi.mocked(guardarHorarioEquipo).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(screen.queryByText('Cambio de entrenador habitual')).not.toBeInTheDocument()
    expect(sincronizarEntrenadorSesionPlanificadaHoy).toHaveBeenCalledWith('horario-1', false)
  })

  it('si la comprobación de solapamiento falla, muestra el error y no continúa', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await entrarEnEdicionYCambiarEntrenador(usuario)

    vi.mocked(comprobarSolapamientoHorarios).mockResolvedValue({
      ok: false,
      error: 'No se ha podido comprobar disponibilidad: fallo de red',
    })

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('No se ha podido comprobar disponibilidad: fallo de red')).toBeInTheDocument()
    expect(comprobarReasignacionSesionPlanificadaHoy).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})

describe('FilaHorarioEquipo — fusión de canchas (issue #259)', () => {
  const CONFLICTO_EQUIPO = {
    id: 'horario-pareja',
    dia_semana: 1,
    hora_inicio: '18:00:00',
    duracion_minutos: 90,
    vigente_desde: '2000-01-01',
    vigente_hasta: null,
    equipos: { nombre: 'Equipo actual' },
    motivo: 'equipo' as const,
    equipo_id: 'equipo-1',
    compartido_con_id: null,
    // Mismo entrenador que HORARIO — sin conflicto de entrenador (issue
    // #261) al fusionar, así que estos tests siguen probando solo la
    // decisión de fusión, no ModalEntrenadorFusion (cubierto aparte).
    entrenador_habitual_id: 'ent-actual',
  }

  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(guardarHorarioEquipo).mockReset().mockResolvedValue({ ok: true })
    vi.mocked(comprobarReasignacionSesionPlanificadaHoy).mockReset().mockResolvedValue([])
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
    expect(guardarHorarioEquipo).toHaveBeenCalledWith(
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

    expect(guardarHorarioEquipo).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('issue #261: si la pareja tiene otro entrenador, pregunta quién se queda antes de guardar', async () => {
    const usuario = userEvent.setup()
    vi.mocked(comprobarSolapamientoHorarios).mockReset().mockResolvedValue({
      ok: true,
      existentes: [{ ...CONFLICTO_EQUIPO, entrenador_habitual_id: 'ent-nuevo' }],
    })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await screen.findByText('Coincide con otro horario del equipo')
    await usuario.click(botonDelModalFusion('Es un único entrenamiento en dos pistas'))

    await screen.findByText('¿Quién lleva el entrenamiento fusionado?')
    await usuario.click(screen.getByRole('button', { name: /Pedro Gómez/ }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(guardarHorarioEquipo).toHaveBeenCalledWith(
      'horario-1',
      expect.objectContaining({ fusionarConId: 'horario-pareja', entrenadorId: 'ent-nuevo' })
    )
  })

  it('con más de un conflicto de equipo, no ofrece fusión y mantiene el aviso de confirm()', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(comprobarSolapamientoHorarios).mockReset().mockResolvedValue({
      ok: true,
      existentes: [CONFLICTO_EQUIPO, { ...CONFLICTO_EQUIPO, id: 'horario-pareja-2' }],
    })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(confirm).toHaveBeenCalled()
    expect(screen.queryByText('Coincide con otro horario del equipo')).not.toBeInTheDocument()
    expect(guardarHorarioEquipo).toHaveBeenCalledWith('horario-1', expect.objectContaining({ fusionarConId: null }))
  })
})

describe('FilaHorarioEquipo — par fusionado (issue #261)', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(dividirHorarioEquipo).mockReset()
    vi.stubGlobal('confirm', vi.fn(() => true))
  })

  it('con horarioPareja, muestra "Cancha 1 + Cancha 2" y el botón Dividir', () => {
    renderFila({
      horario: { ...HORARIO, fusionado_con_id: 'horario-pareja' },
      horarioPareja: { nombreCancha: 'Pista 2' },
    })

    expect(screen.getByText(/Pista 1 \+ Pista 2/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dividir' })).toBeInTheDocument()
  })

  it('Dividir pide confirmación, llama a la Server Action y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(dividirHorarioEquipo).mockResolvedValue({ ok: true })
    renderFila({
      horario: { ...HORARIO, fusionado_con_id: 'horario-pareja' },
      horarioPareja: { nombreCancha: 'Pista 2' },
    })

    await usuario.click(screen.getByRole('button', { name: 'Dividir' }))

    expect(confirm).toHaveBeenCalled()
    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(dividirHorarioEquipo).toHaveBeenCalledWith('horario-1')
  })

  it('sin horarioPareja, no muestra el botón Dividir', () => {
    renderFila()
    expect(screen.queryByRole('button', { name: 'Dividir' })).not.toBeInTheDocument()
  })
})

describe('FilaHorarioEquipo — borrar', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(borrarHorarioEquipo).mockReset()
    vi.stubGlobal('confirm', vi.fn(() => true))
  })

  it('pide confirmación, borra vía la Server Action y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(borrarHorarioEquipo).mockResolvedValue({ ok: true })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(confirm).toHaveBeenCalled()
    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(borrarHorarioEquipo).toHaveBeenCalledWith('horario-1')
  })
})

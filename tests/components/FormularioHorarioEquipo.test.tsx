import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioHorarioEquipo from '@/app/admin/temporadas/[id]/equipos/[equipoId]/FormularioHorarioEquipo'
import { comprobarSolapamientoHorarios, crearHorarioEquipo } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/horariosActions'
import { selectJuntoAEtiqueta, inputJuntoAEtiqueta } from './helpers/porEtiqueta'

// Migrado a Server Action en la techdebt #118: el componente llama a
// comprobarSolapamientoHorarios()/crearHorarioEquipo()
// (app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts) en vez de al SDK de Supabase
// directamente.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/temporadas/[id]/equipos/[equipoId]/horariosActions', () => ({
  comprobarSolapamientoHorarios: vi.fn(),
  crearHorarioEquipo: vi.fn(),
}))

const PABELLON_UNA_CANCHA = {
  id: 'pab-1',
  nombre: 'Benlliure',
  canchas: [{ id: 'cancha-1', nombre: 'Pista 1' }],
}
const PABELLON_DOS_CANCHAS = {
  id: 'pab-2',
  nombre: 'Polideportivo',
  canchas: [
    { id: 'cancha-2a', nombre: 'Pista 1' },
    { id: 'cancha-2b', nombre: 'Pista 2' },
  ],
}
const ENTRENADORES = [{ id: 'ent-1', nombre: 'Marta Ruiz' }]

function renderFormulario(pabellones = [PABELLON_UNA_CANCHA, PABELLON_DOS_CANCHAS], duracionPorDefectoMinutos = 90) {
  return render(
    <FormularioHorarioEquipo
      equipoId="equipo-1"
      pabellones={pabellones}
      entrenadores={ENTRENADORES}
      entrenadorPrincipalId={null}
      entrenadorSecundarioId={null}
      duracionPorDefectoMinutos={duracionPorDefectoMinutos}
      finTemporada="2027-06-30"
    />
  )
}

async function abrirFormulario(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(screen.getByRole('button', { name: /Añadir horario planificado/ }))
}

// El formulario ya tiene su propio botón "Cancelar" (cierra el formulario) —
// hay que acotar la búsqueda al modal de fusión para no toparse con esa
// ambigüedad al pedir el "Cancelar" del modal (issue #259).
function botonDelModalFusion(nombre: string): HTMLElement {
  const cabecera = screen.getByText('Coincide con otro horario del equipo')
  return within(cabecera.parentElement as HTMLElement).getByRole('button', { name: nombre })
}

// Rellena los campos obligatorios salvo hora/horaFin, que cada test decide
// por separado (son el foco de la mayoría de estos casos).
async function elegirPabellonYEntrenador(usuario: ReturnType<typeof userEvent.setup>, pabellonId: string) {
  await usuario.selectOptions(selectJuntoAEtiqueta('Día'), '1')
  await usuario.selectOptions(selectJuntoAEtiqueta('Pabellón'), pabellonId)
  await usuario.selectOptions(selectJuntoAEtiqueta('Entrenador'), 'ent-1')
}

describe('FormularioHorarioEquipo', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(comprobarSolapamientoHorarios).mockReset()
    vi.mocked(crearHorarioEquipo).mockReset()
  })

  it('al elegir un pabellón de una sola cancha, la asigna automáticamente y no muestra el selector de cancha (regresión #84)', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await abrirFormulario(usuario)

    await usuario.selectOptions(selectJuntoAEtiqueta('Pabellón'), 'pab-1')

    expect(screen.queryByText('Cancha')).not.toBeInTheDocument()
  })

  it('reseleccionar el mismo pabellón de una sola cancha mantiene la cancha asignada (regresión #84)', async () => {
    const usuario = userEvent.setup()
    // El bug #84 solo se manifestaba entre dos pabellones (o el mismo dos
    // veces): el onChange vaciaba canchaId y el useEffect no se
    // re-disparaba al no cambiar pabellonId. Aquí forzamos exactamente esa
    // secuencia: seleccionar otro pabellón y volver a seleccionar el
    // primero — si volviera a fallar, el formulario dejaría canchaId vacío
    // sin ningún indicio visual, y el submit fallaría con un error genérico.
    renderFormulario()
    await abrirFormulario(usuario)
    await elegirPabellonYEntrenador(usuario, 'pab-1')
    await usuario.selectOptions(selectJuntoAEtiqueta('Pabellón'), 'pab-2')
    await usuario.selectOptions(selectJuntoAEtiqueta('Cancha'), 'cancha-2a')
    await usuario.selectOptions(selectJuntoAEtiqueta('Pabellón'), 'pab-1')

    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '18:00' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '19:00' } })
    vi.mocked(comprobarSolapamientoHorarios).mockResolvedValue({ ok: true, existentes: [] })
    vi.mocked(crearHorarioEquipo).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(crearHorarioEquipo).toHaveBeenCalledWith(
      expect.objectContaining({ canchaId: 'cancha-1' })
    )
  })

  it('feature #75: "Hasta" se precarga con el fin de la temporada y viaja a la acción con "Desde"', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await abrirFormulario(usuario)
    await elegirPabellonYEntrenador(usuario, 'pab-1')
    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '18:00' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '19:00' } })
    fireEvent.change(inputJuntoAEtiqueta('Desde'), { target: { value: '2026-10-05' } })
    vi.mocked(comprobarSolapamientoHorarios).mockResolvedValue({ ok: true, existentes: [] })
    vi.mocked(crearHorarioEquipo).mockResolvedValue({ ok: true })

    expect(inputJuntoAEtiqueta('Hasta')).toHaveValue('2027-06-30')
    await usuario.click(screen.getByRole('button', { name: 'Crear' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(crearHorarioEquipo).toHaveBeenCalledWith(
      expect.objectContaining({ vigenteDesde: '2026-10-05', vigenteHasta: '2027-06-30' })
    )
  })

  it('feature #75: sin fecha de fin, o con fin anterior al inicio, no crea nada', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await abrirFormulario(usuario)
    await elegirPabellonYEntrenador(usuario, 'pab-1')
    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '18:00' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '19:00' } })

    fireEvent.change(inputJuntoAEtiqueta('Hasta'), { target: { value: '' } })
    await usuario.click(screen.getByRole('button', { name: 'Crear' }))
    expect(await screen.findByText(/fecha de fin del horario/i)).toBeInTheDocument()

    fireEvent.change(inputJuntoAEtiqueta('Desde'), { target: { value: '2026-10-05' } })
    fireEvent.change(inputJuntoAEtiqueta('Hasta'), { target: { value: '2026-10-01' } })
    await usuario.click(screen.getByRole('button', { name: 'Crear' }))
    expect(await screen.findByText(/no puede ser anterior/i)).toBeInTheDocument()

    expect(crearHorarioEquipo).not.toHaveBeenCalled()
  })

  it('al fijar la hora de inicio sin hora de fin todavía, sugiere +90 minutos', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await abrirFormulario(usuario)

    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '18:00' } })

    expect(inputJuntoAEtiqueta('Hora fin')).toHaveValue('19:30')
  })

  it('sugiere la duración por defecto del club (Ajustes › General, feature #674)', async () => {
    const usuario = userEvent.setup()
    renderFormulario(undefined, 60)
    await abrirFormulario(usuario)

    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '18:00' } })

    expect(inputJuntoAEtiqueta('Hora fin')).toHaveValue('19:00')
  })

  it('al cambiar la hora de inicio con una duración ya marcada, mantiene esa duración', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await abrirFormulario(usuario)

    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '18:00' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '20:00' } }) // duración manual: 2h
    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '19:00' } })

    expect(inputJuntoAEtiqueta('Hora fin')).toHaveValue('21:00')
  })

  it('rechaza un entrenamiento de más de 3 horas sin llegar a comprobar disponibilidad', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await abrirFormulario(usuario)
    await elegirPabellonYEntrenador(usuario, 'pab-1')
    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '08:00' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '12:00' } }) // 4h

    await usuario.click(screen.getByRole('button', { name: 'Crear' }))

    expect(await screen.findByText('Un entrenamiento no puede durar más de 3 horas.')).toBeInTheDocument()
    expect(comprobarSolapamientoHorarios).not.toHaveBeenCalled()
  })

  it('si hay un horario que se solapa en la misma cancha, muestra el conflicto y no crea el horario', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await abrirFormulario(usuario)
    await elegirPabellonYEntrenador(usuario, 'pab-1')
    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '18:00' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '19:30' } })

    vi.mocked(comprobarSolapamientoHorarios).mockResolvedValue({
      ok: true,
      existentes: [
        {
          id: 'horario-existente',
          dia_semana: 1,
          hora_inicio: '18:30:00',
          duracion_minutos: 60,
          vigente_desde: '2000-01-01',
          vigente_hasta: null,
          equipos: { nombre: 'Alevín A' },
          motivo: 'cancha',
          equipo_id: 'otro-equipo',
          compartido_con_id: null,
          entrenador_habitual_id: 'ent-1',
        },
      ],
    })

    await usuario.click(screen.getByRole('button', { name: 'Crear' }))

    expect(await screen.findByText(/se solapa con Alevín A/)).toBeInTheDocument()
    expect(crearHorarioEquipo).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  // Feature #827: mismo hueco exacto (cancha, día, hora y duración) que otro equipo.
  const HORARIO_OTRO_EQUIPO_MISMA_FRANJA = {
    id: 'horario-adultos-2',
    dia_semana: 1,
    hora_inicio: '18:00:00',
    duracion_minutos: 90,
    vigente_desde: '2000-01-01',
    vigente_hasta: null,
    equipos: { nombre: 'ADULTOS 2' },
    motivo: 'cancha' as const,
    equipo_id: 'equipo-adultos-2',
    compartido_con_id: null,
    entrenador_habitual_id: 'ent-1',
  }

  async function prepararMismaFranjaOtroEquipo(usuario: ReturnType<typeof userEvent.setup>, horaFin = '19:30') {
    await abrirFormulario(usuario)
    await elegirPabellonYEntrenador(usuario, 'pab-1')
    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '18:00' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: horaFin } })
    vi.mocked(comprobarSolapamientoHorarios).mockResolvedValue({ ok: true, existentes: [HORARIO_OTRO_EQUIPO_MISMA_FRANJA] })
  }

  it('feature #827: misma franja exacta que otro equipo pregunta si entrenan juntos y crea con compartirConId', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await prepararMismaFranjaOtroEquipo(usuario)
    vi.mocked(crearHorarioEquipo).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear' }))
    expect(await screen.findByText('La cancha ya está ocupada')).toBeInTheDocument()
    expect(screen.getByText(/ADULTOS 2 ya entrena el/)).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Entrenan juntos' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(crearHorarioEquipo).toHaveBeenCalledWith(expect.objectContaining({ compartirConId: 'horario-adultos-2' }))
  })

  it('feature #827: cancelar la pregunta de entrenamiento compartido no crea nada', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await prepararMismaFranjaOtroEquipo(usuario)

    await usuario.click(screen.getByRole('button', { name: 'Crear' }))
    const cabecera = await screen.findByText('La cancha ya está ocupada')
    await usuario.click(within(cabecera.parentElement as HTMLElement).getByRole('button', { name: 'Cancelar' }))

    expect(crearHorarioEquipo).not.toHaveBeenCalled()
  })

  it('feature #827: con otra duración no se ofrece compartir, sigue bloqueando', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await prepararMismaFranjaOtroEquipo(usuario, '19:00')

    await usuario.click(screen.getByRole('button', { name: 'Crear' }))

    expect(await screen.findByText(/se solapa con ADULTOS 2/)).toBeInTheDocument()
    expect(screen.queryByText('La cancha ya está ocupada')).not.toBeInTheDocument()
    expect(crearHorarioEquipo).not.toHaveBeenCalled()
  })

  const CONFLICTO_EQUIPO_UNICO = {
    id: 'horario-otra-cancha',
    dia_semana: 1,
    hora_inicio: '18:30:00',
    duracion_minutos: 60,
    vigente_desde: '2000-01-01',
    vigente_hasta: null,
    equipos: { nombre: 'Alevín A' },
    motivo: 'equipo' as const,
    equipo_id: 'equipo-1',
    compartido_con_id: null,
    entrenador_habitual_id: 'ent-1',
  }

  async function prepararConflictoEquipoUnico(usuario: ReturnType<typeof userEvent.setup>) {
    await abrirFormulario(usuario)
    await elegirPabellonYEntrenador(usuario, 'pab-1')
    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '18:00' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '19:30' } })
    vi.mocked(comprobarSolapamientoHorarios).mockResolvedValue({ ok: true, existentes: [CONFLICTO_EQUIPO_UNICO] })
  }

  it('issue #259: con exactamente un conflicto de equipo, pregunta con el modal de fusión y "Son entrenamientos independientes" crea sin fusionar', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await prepararConflictoEquipoUnico(usuario)
    vi.mocked(crearHorarioEquipo).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear' }))

    expect(await screen.findByText('Coincide con otro horario del equipo')).toBeInTheDocument()
    await usuario.click(botonDelModalFusion('Son entrenamientos independientes'))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(crearHorarioEquipo).toHaveBeenCalledWith(expect.objectContaining({ fusionarConId: null }))
  })

  it('issue #259: elegir "Es un único entrenamiento en dos pistas" crea con fusionarConId a la pareja', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await prepararConflictoEquipoUnico(usuario)
    vi.mocked(crearHorarioEquipo).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear' }))
    await screen.findByText('Coincide con otro horario del equipo')
    await usuario.click(botonDelModalFusion('Es un único entrenamiento en dos pistas'))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(crearHorarioEquipo).toHaveBeenCalledWith(
      expect.objectContaining({ fusionarConId: 'horario-otra-cancha' })
    )
  })

  it('issue #259: cancelar el modal de fusión no crea nada', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await prepararConflictoEquipoUnico(usuario)

    await usuario.click(screen.getByRole('button', { name: 'Crear' }))
    await screen.findByText('Coincide con otro horario del equipo')
    await usuario.click(botonDelModalFusion('Cancelar'))

    expect(crearHorarioEquipo).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('issue #164: con más de un conflicto de equipo simultáneo, la fusión es ambigua y se mantiene el aviso de confirm()', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    renderFormulario()
    await abrirFormulario(usuario)
    await elegirPabellonYEntrenador(usuario, 'pab-1')
    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '18:00' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '19:30' } })

    vi.mocked(comprobarSolapamientoHorarios).mockResolvedValue({
      ok: true,
      existentes: [
        CONFLICTO_EQUIPO_UNICO,
        { ...CONFLICTO_EQUIPO_UNICO, id: 'horario-otra-cancha-2', equipos: { nombre: 'Alevín A' } },
      ],
    })
    vi.mocked(crearHorarioEquipo).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('en otra cancha que se solapa'))
    expect(screen.queryByText('Coincide con otro horario del equipo')).not.toBeInTheDocument()
    expect(crearHorarioEquipo).toHaveBeenCalledWith(expect.objectContaining({ fusionarConId: null }))
  })

  it('camino feliz: crea el horario con los datos del formulario y refresca', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await abrirFormulario(usuario)
    await elegirPabellonYEntrenador(usuario, 'pab-1')
    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '18:00' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '19:30' } })

    vi.mocked(comprobarSolapamientoHorarios).mockResolvedValue({ ok: true, existentes: [] })
    vi.mocked(crearHorarioEquipo).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(crearHorarioEquipo).toHaveBeenCalledWith(
      expect.objectContaining({
        equipoId: 'equipo-1',
        canchaId: 'cancha-1',
        diaSemana: 1,
        horaInicio: '18:00',
        duracionMinutos: 90,
        entrenadorId: 'ent-1',
      })
    )
  })
})

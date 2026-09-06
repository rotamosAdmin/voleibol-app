import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PaginaEntrenamientoPuntual from '@/app/entrenador/puntual/page'
import { construirFechaHora } from '@/lib/zonaHoraria'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'
import { inputJuntoAEtiqueta } from './helpers/porEtiqueta'

const routerPush = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

const EQUIPO_PROPIO = { id: 'equipo-1', nombre: 'Alevín A', tipo_liga: 'federado' }
const EQUIPO_OTRO = { id: 'equipo-2', nombre: 'Cadete B', tipo_liga: 'nacional' }
const TODOS_LOS_EQUIPOS = [EQUIPO_PROPIO, EQUIPO_OTRO]
const MIS_HORARIOS = [{ equipo_id: EQUIPO_PROPIO.id, equipos: EQUIPO_PROPIO }]

const PABELLON_UNA_CANCHA = { id: 'pab-1', nombre: 'Benlliure', canchas: [{ id: 'cancha-1', nombre: 'Pista 1' }] }
const PABELLON_DOS_CANCHAS = {
  id: 'pab-2',
  nombre: 'Polideportivo',
  canchas: [
    { id: 'cancha-2a', nombre: 'Pista 1' },
    { id: 'cancha-2b', nombre: 'Pista 2' },
  ],
}
const PABELLONES = [PABELLON_UNA_CANCHA, PABELLON_DOS_CANCHAS]

// A diferencia de otros formularios de la app (FormularioHorarioEquipo...),
// aquí "Equipo", "Pabellón" y "Cancha" no envuelven cada label+select en su
// propio contenedor: son hijos directos del <form>. Por eso
// `selectJuntoAEtiqueta` (helpers/porEtiqueta.ts), que busca el <select> a
// través de `parentElement`, no los distingue entre sí — los tres
// comparten el mismo padre. Se localizan en su lugar a partir del texto de
// una de sus <option>, único por campo con los datos de prueba de aquí.
function selectConOpcion(textoOpcion: string): HTMLSelectElement {
  const opcion = screen.getByRole('option', { name: textoOpcion })
  const select = opcion.closest('select')
  if (!select) throw new Error(`No se encontró un <select> con la opción "${textoOpcion}"`)
  return select as HTMLSelectElement
}

function inputFecha(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector('input[type="date"]')
  if (!input) throw new Error('No se encontró el input de fecha')
  return input as HTMLInputElement
}

async function cargarPagina() {
  supabase.encolarFrom({ data: TODOS_LOS_EQUIPOS, error: null }) // equipos
  supabase.encolarFrom({ data: PABELLONES, error: null }) // pabellones
  supabase.encolarFrom({ data: MIS_HORARIOS, error: null }) // horarios_recurrentes propios
  const utils = render(<PaginaEntrenamientoPuntual />)
  await screen.findByText('Entrenamiento puntual')
  return utils
}

// Pabellón de una sola cancha (autoselección), fecha muy futura y hora de
// inicio con la duración por defecto (+90 min, hasta 11:30) — punto de
// partida común a los tests que llegan hasta llamar a las RPC.
async function completarFormularioValido(usuario: ReturnType<typeof userEvent.setup>, container: HTMLElement) {
  await usuario.selectOptions(selectConOpcion('Alevín A'), EQUIPO_PROPIO.id)
  await usuario.selectOptions(selectConOpcion('Benlliure'), PABELLON_UNA_CANCHA.id)
  fireEvent.change(inputFecha(container), { target: { value: '2099-06-15' } })
  fireEvent.change(inputJuntoAEtiqueta('Hora inicio'), { target: { value: '10:00' } })
}

describe('PaginaEntrenamientoPuntual', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerPush.mockClear()
  })

  it('con un pabellón de una sola cancha, la asigna automáticamente sin mostrar el selector', async () => {
    const usuario = userEvent.setup()
    await cargarPagina()

    await usuario.selectOptions(selectConOpcion('Benlliure'), PABELLON_UNA_CANCHA.id)

    expect(screen.queryByText('Cancha')).not.toBeInTheDocument()
  })

  it('con un pabellón de varias canchas, muestra el selector de cancha', async () => {
    const usuario = userEvent.setup()
    await cargarPagina()

    await usuario.selectOptions(selectConOpcion('Polideportivo'), PABELLON_DOS_CANCHAS.id)

    expect(selectConOpcion('Pista 2')).toBeInTheDocument()
  })

  it('sugiere +90 minutos al fijar la hora de inicio sin hora de fin todavía', async () => {
    await cargarPagina()

    fireEvent.change(inputJuntoAEtiqueta('Hora inicio'), { target: { value: '18:00' } })

    expect(inputJuntoAEtiqueta('Hora fin')).toHaveValue('19:30')
  })

  it('al cambiar la hora de inicio con una duración ya marcada, mantiene esa duración', async () => {
    await cargarPagina()

    fireEvent.change(inputJuntoAEtiqueta('Hora inicio'), { target: { value: '18:00' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '20:00' } }) // duración manual: 2h
    fireEvent.change(inputJuntoAEtiqueta('Hora inicio'), { target: { value: '19:00' } })

    expect(inputJuntoAEtiqueta('Hora fin')).toHaveValue('21:00')
  })

  it('con campos incompletos, no deja crear ni consulta ninguna RPC', async () => {
    const usuario = userEvent.setup()
    await cargarPagina()

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    expect(
      await screen.findByText('Completa equipo, pabellón/cancha, fecha, hora de inicio y hora de fin.')
    ).toBeInTheDocument()
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('si la hora de fin coincide con la de inicio, lo rechaza', async () => {
    const usuario = userEvent.setup()
    const { container } = await cargarPagina()
    await completarFormularioValido(usuario, container)
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '10:00' } })

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    expect(await screen.findByText('La hora de fin debe ser distinta de la hora de inicio.')).toBeInTheDocument()
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('rechaza un entrenamiento de más de 3 horas', async () => {
    const usuario = userEvent.setup()
    const { container } = await cargarPagina()
    await completarFormularioValido(usuario, container)
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '14:00' } }) // 4h

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    expect(await screen.findByText('Un entrenamiento no puede durar más de 3 horas.')).toBeInTheDocument()
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('rechaza una fecha/hora que ya ha pasado', async () => {
    const usuario = userEvent.setup()
    const { container } = await cargarPagina()
    await usuario.selectOptions(selectConOpcion('Alevín A'), EQUIPO_PROPIO.id)
    await usuario.selectOptions(selectConOpcion('Benlliure'), PABELLON_UNA_CANCHA.id)
    fireEvent.change(inputFecha(container), { target: { value: '2000-01-01' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora inicio'), { target: { value: '10:00' } })

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    expect(
      await screen.findByText('No puedes crear un entrenamiento en una fecha u hora que ya ha pasado.')
    ).toBeInTheDocument()
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('camino feliz: crea el entrenamiento con el payload correcto y navega a la lista de hoy', async () => {
    const usuario = userEvent.setup()
    const { container } = await cargarPagina()
    await completarFormularioValido(usuario, container)

    supabase.encolarRpc({ data: [], error: null }) // comprobar_conflicto_horario: sin conflictos
    supabase.encolarRpc({ data: 8, error: null }) // balones_disponibles_cancha
    supabase.encolarRpc({ data: 'sesion-nueva-1', error: null }) // crear_entrenamiento_puntual
    supabase.encolarFrom({ data: null, error: null }) // no hay incidencia de conflicto

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/entrenador'))
    expect(supabase.rpc).toHaveBeenCalledWith('crear_entrenamiento_puntual', {
      p_equipo_id: EQUIPO_PROPIO.id,
      p_cancha_id: PABELLON_UNA_CANCHA.canchas[0].id,
      p_fecha_hora: construirFechaHora('2099-06-15', '10:00'),
      p_balones_recibidos: 8,
      p_duracion_minutos: 90,
      p_tipo_balon: 'v4000',
    })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('con "Otro equipo del club" y liga Nacional, usa el balón V5000 en el payload', async () => {
    const usuario = userEvent.setup()
    const { container } = await cargarPagina()

    await usuario.selectOptions(selectConOpcion('Alevín A'), 'Otro equipo del club…')
    await usuario.selectOptions(selectConOpcion('Cadete B'), EQUIPO_OTRO.id)
    await usuario.selectOptions(selectConOpcion('Benlliure'), PABELLON_UNA_CANCHA.id)
    fireEvent.change(inputFecha(container), { target: { value: '2099-06-15' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora inicio'), { target: { value: '10:00' } })

    supabase.encolarRpc({ data: [], error: null })
    supabase.encolarRpc({ data: 4, error: null })
    supabase.encolarRpc({ data: 'sesion-nueva-2', error: null })
    supabase.encolarFrom({ data: null, error: null })

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/entrenador'))
    expect(supabase.rpc).toHaveBeenCalledWith(
      'crear_entrenamiento_puntual',
      expect.objectContaining({ p_equipo_id: EQUIPO_OTRO.id, p_tipo_balon: 'v5000' })
    )
  })

  it('si hay conflicto de horario y se confirma, crea el entrenamiento y avisa al gestor de material', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    const { container } = await cargarPagina()
    await completarFormularioValido(usuario, container)

    supabase.encolarRpc({ data: [{ equipo_nombre: 'Infantil B', hora_texto: '10:00' }], error: null })
    supabase.encolarRpc({ data: 3, error: null })
    supabase.encolarRpc({ data: 'sesion-nueva-3', error: null })
    supabase.encolarFrom({ data: { id: 'incidencia-1' }, error: null }) // la RPC ya dejó creada la incidencia

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/entrenador'))
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Infantil B a las 10:00'))
    expect(fetch).toHaveBeenCalledWith(
      '/api/notificar-incidencia',
      expect.objectContaining({ body: JSON.stringify({ incidenciaId: 'incidencia-1' }) })
    )
  })

  it('si hay conflicto de horario y se cancela, no crea nada', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    const { container } = await cargarPagina()
    await completarFormularioValido(usuario, container)

    supabase.encolarRpc({ data: [{ equipo_nombre: 'Infantil B', hora_texto: '10:00' }], error: null })

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    await waitFor(() => expect(confirm).toHaveBeenCalled())
    expect(supabase.rpc).toHaveBeenCalledTimes(1)
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('si falla la comprobación de disponibilidad, muestra el error y no crea nada', async () => {
    const usuario = userEvent.setup()
    const { container } = await cargarPagina()
    await completarFormularioValido(usuario, container)

    supabase.encolarRpc({ data: null, error: { message: 'fallo de red' } })

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    expect(await screen.findByText('No se ha podido comprobar disponibilidad: fallo de red')).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('si falla la creación del entrenamiento, muestra el error', async () => {
    const usuario = userEvent.setup()
    const { container } = await cargarPagina()
    await completarFormularioValido(usuario, container)

    supabase.encolarRpc({ data: [], error: null })
    supabase.encolarRpc({ data: 5, error: null })
    supabase.encolarRpc({ data: null, error: { message: 'cancha ocupada' } })

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    expect(await screen.findByText('No se ha podido crear el entrenamiento: cancha ocupada')).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
  })
})

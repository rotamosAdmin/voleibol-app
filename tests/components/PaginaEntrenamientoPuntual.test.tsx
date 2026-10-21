import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PaginaEntrenamientoPuntual from '@/app/entrenador/puntual/PantallaEntrenamientoPuntual'
import { construirFechaHora, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import {
  cargarDatosEntrenamientoPuntual,
  comprobarConflictoHorarioPuntual,
  crearEntrenamientoPuntual,
} from '@/app/entrenador/puntual/actions'
import { inputJuntoAEtiqueta } from './helpers/porEtiqueta'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// Migrado a Server Action en la techdebt #118: el componente llama a las
// acciones de app/entrenador/puntual/actions.ts en vez de al SDK de
// Supabase directamente. El aviso por email al gestor de material cuando
// hay conflicto de horario ahora lo dispara la propia Server Action
// (llamando directamente a notificarIncidencia(), sin fetch a
// /api/notificar-incidencia) — deja de ser observable desde este test.

const routerPush = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush }),
}))

vi.mock('@/app/entrenador/puntual/actions', () => ({
  cargarDatosEntrenamientoPuntual: vi.fn(),
  comprobarConflictoHorarioPuntual: vi.fn(),
  crearEntrenamientoPuntual: vi.fn(),
}))

const EQUIPO_PROPIO = { id: 'equipo-1', nombre: 'Alevín A', tipo_liga: 'federado' }
const EQUIPO_OTRO = { id: 'equipo-2', nombre: 'Cadete B', tipo_liga: 'nacional' }
const TODOS_LOS_EQUIPOS = [EQUIPO_PROPIO, EQUIPO_OTRO]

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

// "Equipo", "Pabellón" y "Cancha" se localizan a partir del texto de una
// de sus <option>, único por campo con los datos de prueba de aquí —
// evita depender de la estructura exacta de cada <FormField>.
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

async function cargarPagina(duracionPorDefectoMinutos = 90) {
  vi.mocked(cargarDatosEntrenamientoPuntual).mockResolvedValue({
    misEquipos: [EQUIPO_PROPIO],
    todosLosEquipos: TODOS_LOS_EQUIPOS,
    pabellones: PABELLONES,
    duracionPorDefectoMinutos,
  })
  const utils = render(<PaginaEntrenamientoPuntual />)
  await screen.findByText('Crear entrenamiento puntual')
  return utils
}

// Pabellón de una sola cancha (autoselección), fecha muy futura y hora de
// inicio con la duración por defecto (+90 min, hasta 11:30) — punto de
// partida común a los tests que llegan hasta llamar a las Server Actions.
async function completarFormularioValido(usuario: ReturnType<typeof userEvent.setup>, container: HTMLElement) {
  await usuario.selectOptions(selectConOpcion('Alevín A'), EQUIPO_PROPIO.id)
  await usuario.selectOptions(selectConOpcion('Benlliure'), PABELLON_UNA_CANCHA.id)
  fireEvent.change(inputFecha(container), { target: { value: '2099-06-15' } })
  fireEvent.change(inputJuntoAEtiqueta('Hora inicio'), { target: { value: '10:00' } })
}

describe('PaginaEntrenamientoPuntual', () => {
  beforeEach(() => {
    routerPush.mockClear()
    vi.mocked(cargarDatosEntrenamientoPuntual).mockReset()
    vi.mocked(comprobarConflictoHorarioPuntual).mockReset()
    vi.mocked(crearEntrenamientoPuntual).mockReset()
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

  it('sugiere la duración por defecto del club (Ajustes › General, feature #674)', async () => {
    await cargarPagina(75)

    fireEvent.change(inputJuntoAEtiqueta('Hora inicio'), { target: { value: '18:00' } })

    expect(inputJuntoAEtiqueta('Hora fin')).toHaveValue('19:15')
  })

  it('al cambiar la hora de inicio con una duración ya marcada, mantiene esa duración', async () => {
    await cargarPagina()

    fireEvent.change(inputJuntoAEtiqueta('Hora inicio'), { target: { value: '18:00' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '20:00' } }) // duración manual: 2h
    fireEvent.change(inputJuntoAEtiqueta('Hora inicio'), { target: { value: '19:00' } })

    expect(inputJuntoAEtiqueta('Hora fin')).toHaveValue('21:00')
  })

  it('con campos incompletos, no deja crear ni comprueba disponibilidad', async () => {
    const usuario = userEvent.setup()
    await cargarPagina()

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    expect(
      await screen.findByText('Completa equipo, pabellón/cancha, fecha, hora de inicio y hora de fin.')
    ).toBeInTheDocument()
    expect(comprobarConflictoHorarioPuntual).not.toHaveBeenCalled()
  })

  it('si la hora de fin coincide con la de inicio, lo rechaza', async () => {
    const usuario = userEvent.setup()
    const { container } = await cargarPagina()
    await completarFormularioValido(usuario, container)
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '10:00' } })

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    expect(await screen.findByText('La hora de fin debe ser distinta de la hora de inicio.')).toBeInTheDocument()
    expect(comprobarConflictoHorarioPuntual).not.toHaveBeenCalled()
  })

  it('rechaza un entrenamiento de más de 3 horas', async () => {
    const usuario = userEvent.setup()
    const { container } = await cargarPagina()
    await completarFormularioValido(usuario, container)
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '14:00' } }) // 4h

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    expect(await screen.findByText('Un entrenamiento no puede durar más de 3 horas.')).toBeInTheDocument()
    expect(comprobarConflictoHorarioPuntual).not.toHaveBeenCalled()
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
    expect(comprobarConflictoHorarioPuntual).not.toHaveBeenCalled()
  })

  it('camino feliz: crea el entrenamiento con el payload correcto y navega a la lista de hoy', async () => {
    const usuario = userEvent.setup()
    const { container } = await cargarPagina()
    await completarFormularioValido(usuario, container)

    vi.mocked(comprobarConflictoHorarioPuntual).mockResolvedValue({ ok: true, conflictos: [] })
    vi.mocked(crearEntrenamientoPuntual).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/entrenador'))
    expect(crearEntrenamientoPuntual).toHaveBeenCalledWith({
      equipoId: EQUIPO_PROPIO.id,
      canchaId: PABELLON_UNA_CANCHA.canchas[0].id,
      fechaHora: construirFechaHora(zona, '2099-06-15', '10:00'),
      duracionMinutos: 90,
      tipoBalon: 'v4000',
    })
  })

  it('con "Otro equipo del club" y liga Nacional, usa el balón V5000 en el payload', async () => {
    const usuario = userEvent.setup()
    const { container } = await cargarPagina()

    await usuario.selectOptions(selectConOpcion('Alevín A'), 'Otro equipo del club…')
    await usuario.selectOptions(selectConOpcion('Cadete B'), EQUIPO_OTRO.id)
    await usuario.selectOptions(selectConOpcion('Benlliure'), PABELLON_UNA_CANCHA.id)
    fireEvent.change(inputFecha(container), { target: { value: '2099-06-15' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora inicio'), { target: { value: '10:00' } })

    vi.mocked(comprobarConflictoHorarioPuntual).mockResolvedValue({ ok: true, conflictos: [] })
    vi.mocked(crearEntrenamientoPuntual).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/entrenador'))
    expect(crearEntrenamientoPuntual).toHaveBeenCalledWith(
      expect.objectContaining({ equipoId: EQUIPO_OTRO.id, tipoBalon: 'v5000' })
    )
  })

  it('si hay conflicto de horario y se confirma, crea el entrenamiento', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    const { container } = await cargarPagina()
    await completarFormularioValido(usuario, container)

    vi.mocked(comprobarConflictoHorarioPuntual).mockResolvedValue({
      ok: true,
      conflictos: [{ equipo_nombre: 'Infantil B', hora_texto: '10:00', motivo: 'cancha' }],
    })
    vi.mocked(crearEntrenamientoPuntual).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/entrenador'))
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Infantil B a las 10:00'))
    expect(crearEntrenamientoPuntual).toHaveBeenCalled()
  })

  it('si hay conflicto de horario y se cancela, no crea nada', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    const { container } = await cargarPagina()
    await completarFormularioValido(usuario, container)

    vi.mocked(comprobarConflictoHorarioPuntual).mockResolvedValue({
      ok: true,
      conflictos: [{ equipo_nombre: 'Infantil B', hora_texto: '10:00', motivo: 'cancha' }],
    })

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    await waitFor(() => expect(confirm).toHaveBeenCalled())
    expect(crearEntrenamientoPuntual).not.toHaveBeenCalled()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('issue #164: si el conflicto es porque el propio equipo ya entrena en otra cancha (motivo "equipo"), avisa sin mencionar "esa cancha"', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    const { container } = await cargarPagina()
    await completarFormularioValido(usuario, container)

    vi.mocked(comprobarConflictoHorarioPuntual).mockResolvedValue({
      ok: true,
      conflictos: [{ equipo_nombre: 'Alevín A', hora_texto: '10:00', motivo: 'equipo' }],
    })
    vi.mocked(crearEntrenamientoPuntual).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/entrenador'))
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Este equipo ya tiene otro entrenamiento a las 10:00 en otra cancha'))
    expect(confirm).not.toHaveBeenCalledWith(expect.stringContaining('en esa cancha'))
    expect(crearEntrenamientoPuntual).toHaveBeenCalled()
  })

  it('si falla la comprobación de disponibilidad, muestra el error y no crea nada', async () => {
    const usuario = userEvent.setup()
    const { container } = await cargarPagina()
    await completarFormularioValido(usuario, container)

    vi.mocked(comprobarConflictoHorarioPuntual).mockResolvedValue({
      ok: false,
      error: 'No se ha podido comprobar disponibilidad: fallo de red',
    })

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    expect(await screen.findByText('No se ha podido comprobar disponibilidad: fallo de red')).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('si falla la creación del entrenamiento, muestra el error', async () => {
    const usuario = userEvent.setup()
    const { container } = await cargarPagina()
    await completarFormularioValido(usuario, container)

    vi.mocked(comprobarConflictoHorarioPuntual).mockResolvedValue({ ok: true, conflictos: [] })
    vi.mocked(crearEntrenamientoPuntual).mockResolvedValue({
      ok: false,
      error: 'No se ha podido crear el entrenamiento: cancha ocupada',
    })

    await usuario.click(screen.getByRole('button', { name: 'Crear entrenamiento' }))

    expect(await screen.findByText('No se ha podido crear el entrenamiento: cancha ocupada')).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
  })
})

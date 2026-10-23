import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mensajeDeConfirmacion, responderConfirmacion } from '../setup/confirmacion'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioPartido from '@/components/partidos/FormularioPartido'
import { construirFechaHora, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { DURACION_PARTIDO_MINUTOS_POR_DEFECTO } from '@/lib/duracionPartido'
import { crearPartido, comprobarConflictoHorarioPartido } from '@/app/admin/temporadas/partidosActions'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// Issue #348: comprobación de conflicto de cancha al dar de alta un partido
// local — mismo patrón de test que PaginaEntrenamientoPuntual.test.tsx
// (aviso no bloqueante vía ModalConfirmacion, sin bloquear el guardado).

vi.mock('@/app/admin/temporadas/partidosActions', () => ({
  crearPartido: vi.fn(),
  comprobarConflictoHorarioPartido: vi.fn(),
}))

// Feature #755: las acciones llegan por props; se pasan las mismas funciones mockeadas.
const ACCIONES = { crear: crearPartido, comprobarConflicto: comprobarConflictoHorarioPartido }

const EQUIPO = { id: 'equipo-1', nombre: 'Infantil A', entrenadorPrincipalId: null }
const PABELLON = { id: 'pab-1', nombre: 'Benlliure', canchas: [{ id: 'cancha-1', nombre: 'Pista 1' }] }

async function completarFormularioLocalValido(usuario: ReturnType<typeof userEvent.setup>) {
  fireEvent.change(screen.getByLabelText('Rival'), { target: { value: 'Club Rival' } })
  fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2099-06-15' } })
  fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '18:00' } })
  await usuario.selectOptions(screen.getByLabelText('Pabellón'), PABELLON.id)
}

describe('FormularioPartido (issue #348 — conflicto de horario)', () => {
  beforeEach(() => {
    vi.mocked(crearPartido).mockReset()
    vi.mocked(comprobarConflictoHorarioPartido).mockReset()
  })

  it('partido de visitante: no comprueba conflicto (no tiene cancha propia)', async () => {
    const usuario = userEvent.setup()
    const onCreado = vi.fn()
    render(<FormularioPartido acciones={ACCIONES} equipos={[EQUIPO]} entrenadores={[]} pabellones={[PABELLON]} onCreado={onCreado} />)

    fireEvent.change(screen.getByLabelText('Rival'), { target: { value: 'Club Rival' } })
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2099-06-15' } })
    fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '18:00' } })
    await usuario.selectOptions(screen.getByLabelText('Sede'), 'visitante')
    fireEvent.change(screen.getByLabelText('Lugar'), { target: { value: 'Pabellón del rival' } })

    vi.mocked(crearPartido).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear partido' }))

    await waitFor(() => expect(onCreado).toHaveBeenCalled())
    expect(comprobarConflictoHorarioPartido).not.toHaveBeenCalled()
    expect(crearPartido).toHaveBeenCalledWith(
      expect.objectContaining({ esLocal: false, lugar: 'Pabellón del rival', direccion: null, ocupacion: null })
    )
  })

  it('issue #438: partido de visitante con dirección la envía para el enlace "Cómo llegar" del deportista', async () => {
    const usuario = userEvent.setup()
    const onCreado = vi.fn()
    render(<FormularioPartido acciones={ACCIONES} equipos={[EQUIPO]} entrenadores={[]} pabellones={[PABELLON]} onCreado={onCreado} />)

    fireEvent.change(screen.getByLabelText('Rival'), { target: { value: 'Club Rival' } })
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2099-06-15' } })
    fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '18:00' } })
    await usuario.selectOptions(screen.getByLabelText('Sede'), 'visitante')
    fireEvent.change(screen.getByLabelText('Lugar'), { target: { value: 'Pabellón del rival' } })
    fireEvent.change(screen.getByLabelText('Dirección (opcional)'), { target: { value: 'Calle Falsa 123' } })

    vi.mocked(crearPartido).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear partido' }))

    await waitFor(() => expect(onCreado).toHaveBeenCalled())
    expect(crearPartido).toHaveBeenCalledWith(expect.objectContaining({ direccion: 'Calle Falsa 123' }))
  })

  it('partido local sin conflicto: comprueba disponibilidad con la duración por defecto y crea directamente', async () => {
    const usuario = userEvent.setup()
    const onCreado = vi.fn()
    render(<FormularioPartido acciones={ACCIONES} equipos={[EQUIPO]} entrenadores={[]} pabellones={[PABELLON]} onCreado={onCreado} />)
    await completarFormularioLocalValido(usuario)

    vi.mocked(comprobarConflictoHorarioPartido).mockResolvedValue({ ok: true, conflictos: [] })
    vi.mocked(crearPartido).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear partido' }))

    await waitFor(() => expect(onCreado).toHaveBeenCalled())
    expect(comprobarConflictoHorarioPartido).toHaveBeenCalledWith(
      ['cancha-1'],
      construirFechaHora(zona, '2099-06-15', '18:00'),
      DURACION_PARTIDO_MINUTOS_POR_DEFECTO,
      EQUIPO.id
    )
    expect(crearPartido).toHaveBeenCalled()
  })

  it('partido local con conflicto y se confirma: crea igualmente el partido', async () => {
    const usuario = userEvent.setup()
    const onCreado = vi.fn()
    render(<FormularioPartido acciones={ACCIONES} equipos={[EQUIPO]} entrenadores={[]} pabellones={[PABELLON]} onCreado={onCreado} />)
    await completarFormularioLocalValido(usuario)

    vi.mocked(comprobarConflictoHorarioPartido).mockResolvedValue({
      ok: true,
      conflictos: [{ sesion_id: 'sesion-1', equipo_nombre: 'Infantil B', hora_texto: '18:00', motivo: 'cancha' }],
    })
    vi.mocked(crearPartido).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear partido' }))

    expect(await mensajeDeConfirmacion()).toContain('Infantil B a las 18:00')
    await responderConfirmacion(true)
    await waitFor(() => expect(onCreado).toHaveBeenCalled())
    expect(crearPartido).toHaveBeenCalled()
  })

  it('feature #841: por defecto ocupa el pabellón completo y se comprueba cada una de sus canchas', async () => {
    const usuario = userEvent.setup()
    const onCreado = vi.fn()
    const dosCanchas = { id: 'pab-2', nombre: 'Municipal', canchas: [{ id: 'c-1', nombre: 'Cancha 1' }, { id: 'c-2', nombre: 'Cancha 2' }] }
    render(<FormularioPartido acciones={ACCIONES} equipos={[EQUIPO]} entrenadores={[]} pabellones={[dosCanchas]} onCreado={onCreado} />)
    fireEvent.change(screen.getByLabelText('Rival'), { target: { value: 'Club Rival' } })
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2099-06-15' } })
    fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '18:00' } })
    await usuario.selectOptions(screen.getByLabelText('Pabellón'), 'pab-2')

    vi.mocked(comprobarConflictoHorarioPartido).mockResolvedValue({ ok: true, conflictos: [] })
    vi.mocked(crearPartido).mockResolvedValue({ ok: true })
    await usuario.click(screen.getByRole('button', { name: 'Crear partido' }))

    await waitFor(() => expect(onCreado).toHaveBeenCalled())
    expect(comprobarConflictoHorarioPartido).toHaveBeenCalledWith(['c-1', 'c-2'], expect.any(String), DURACION_PARTIDO_MINUTOS_POR_DEFECTO, EQUIPO.id)
    expect(crearPartido).toHaveBeenCalledWith(expect.objectContaining({ ocupacion: { pabellonId: 'pab-2', canchaIds: null } }))
  })

  it('feature #841: «Solo algunas canchas» pide marcar al menos una y guarda solo las marcadas', async () => {
    const usuario = userEvent.setup()
    const onCreado = vi.fn()
    const dosCanchas = { id: 'pab-2', nombre: 'Municipal', canchas: [{ id: 'c-1', nombre: 'Cancha 1' }, { id: 'c-2', nombre: 'Cancha 2' }] }
    render(<FormularioPartido acciones={ACCIONES} equipos={[EQUIPO]} entrenadores={[]} pabellones={[dosCanchas]} onCreado={onCreado} />)
    fireEvent.change(screen.getByLabelText('Rival'), { target: { value: 'Club Rival' } })
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2099-06-15' } })
    fireEvent.change(screen.getByLabelText('Hora'), { target: { value: '18:00' } })
    await usuario.selectOptions(screen.getByLabelText('Pabellón'), 'pab-2')
    await usuario.selectOptions(screen.getByLabelText('Ocupa'), 'algunas')

    await usuario.click(screen.getByRole('button', { name: 'Crear partido' }))
    expect(await screen.findByText('Selecciona al menos una cancha.')).toBeInTheDocument()
    expect(crearPartido).not.toHaveBeenCalled()

    vi.mocked(comprobarConflictoHorarioPartido).mockResolvedValue({ ok: true, conflictos: [] })
    vi.mocked(crearPartido).mockResolvedValue({ ok: true })
    await usuario.click(screen.getByLabelText('Cancha 2'))
    await usuario.click(screen.getByRole('button', { name: 'Crear partido' }))

    await waitFor(() => expect(onCreado).toHaveBeenCalled())
    expect(comprobarConflictoHorarioPartido).toHaveBeenCalledWith(['c-2'], expect.any(String), DURACION_PARTIDO_MINUTOS_POR_DEFECTO, EQUIPO.id)
    expect(crearPartido).toHaveBeenCalledWith(expect.objectContaining({ ocupacion: { pabellonId: 'pab-2', canchaIds: ['c-2'] } }))
  })

  it('partido local con conflicto y se cancela: no crea nada', async () => {
    const usuario = userEvent.setup()
    const onCreado = vi.fn()
    render(<FormularioPartido acciones={ACCIONES} equipos={[EQUIPO]} entrenadores={[]} pabellones={[PABELLON]} onCreado={onCreado} />)
    await completarFormularioLocalValido(usuario)

    vi.mocked(comprobarConflictoHorarioPartido).mockResolvedValue({
      ok: true,
      conflictos: [{ sesion_id: 'sesion-1', equipo_nombre: 'Infantil B', hora_texto: '18:00', motivo: 'cancha' }],
    })

    await usuario.click(screen.getByRole('button', { name: 'Crear partido' }))

    await mensajeDeConfirmacion()
    await responderConfirmacion(false)
    expect(crearPartido).not.toHaveBeenCalled()
    expect(onCreado).not.toHaveBeenCalled()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ModalPartido from '@/components/partidos/ModalPartido'
import type { PartidoEditable, EquipoOpcion } from '@/lib/partidos/gestionPartidos'
import { actualizarPartido, comprobarConflictoHorarioPartido, cambiarEstadoPartido } from '@/app/admin/temporadas/partidosActions'

// Issue #348: al editar, comprobar_conflicto_horario() no sabe que la fila
// que devuelve ES el propio partido que se está editando — ModalPartido
// debe descartarla de los conflictos antes de avisar, o cualquier edición
// sin tocar cancha/hora mostraría un confirm() contra sí misma.

vi.mock('@/app/admin/temporadas/partidosActions', () => ({
  actualizarPartido: vi.fn(),
  comprobarConflictoHorarioPartido: vi.fn(),
  cambiarEstadoPartido: vi.fn(),
}))

const EQUIPO: EquipoOpcion = { id: 'equipo-1', nombre: 'Infantil A', entrenadorPrincipalId: null }
const PABELLON = { id: 'pab-1', nombre: 'Benlliure', canchas: [{ id: 'cancha-1', nombre: 'Pista 1' }] }

// Feature #755: las acciones llegan por props; se pasan las mismas funciones mockeadas.
const ACCIONES = {
  actualizar: actualizarPartido,
  cambiarEstado: cambiarEstadoPartido,
  comprobarConflicto: comprobarConflictoHorarioPartido,
  guardarResultado: vi.fn(),
  quitarResultado: vi.fn(),
}

const PARTIDO: PartidoEditable = {
  id: 'partido-1',
  equipoId: EQUIPO.id,
  rival: 'Club Rival',
  fechaHora: '2099-06-15T18:00:00+02:00',
  fechaPorConfirmar: false,
  esLocal: true,
  ocupacion: { pabellonId: 'pab-1', canchaIds: null },
  lugar: null,
  direccion: null,
  jornada: null,
  competicion: null,
  entrenadorId: null,
  estado: 'confirmado',
  setsFavor: null,
  setsContra: null,
  detalleSets: null,
  setsPorPartido: null,
  resultadoManual: false,
  sincronizado: false,
}

describe('ModalPartido (issue #348 — conflicto de horario al editar)', () => {
  beforeEach(() => {
    vi.mocked(actualizarPartido).mockReset()
    vi.mocked(comprobarConflictoHorarioPartido).mockReset()
    vi.mocked(cambiarEstadoPartido).mockReset()
  })

  it('descarta el propio partido de los conflictos: guarda sin pedir confirmación', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false)) // si se llamara, el test fallaría igualmente al esperar el guardado
    const onGuardado = vi.fn()
    render(
      <ModalPartido partido={PARTIDO} acciones={ACCIONES} equipos={[EQUIPO]} entrenadores={[]} pabellones={[PABELLON]} onCerrar={vi.fn()} onGuardado={onGuardado} />
    )

    vi.mocked(comprobarConflictoHorarioPartido).mockResolvedValue({
      ok: true,
      // La única fila es el propio partido que se está editando.
      conflictos: [{ sesion_id: PARTIDO.id, equipo_nombre: EQUIPO.nombre, hora_texto: '18:00', motivo: 'cancha' }],
    })
    vi.mocked(actualizarPartido).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(onGuardado).toHaveBeenCalled())
    expect(confirm).not.toHaveBeenCalled()
    expect(actualizarPartido).toHaveBeenCalled()
  })

  it('un conflicto de OTRO partido/entrenamiento sí pide confirmación', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    const onGuardado = vi.fn()
    render(
      <ModalPartido partido={PARTIDO} acciones={ACCIONES} equipos={[EQUIPO]} entrenadores={[]} pabellones={[PABELLON]} onCerrar={vi.fn()} onGuardado={onGuardado} />
    )

    vi.mocked(comprobarConflictoHorarioPartido).mockResolvedValue({
      ok: true,
      conflictos: [{ sesion_id: 'otro-partido', equipo_nombre: 'Infantil B', hora_texto: '18:00', motivo: 'cancha' }],
    })
    vi.mocked(actualizarPartido).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(onGuardado).toHaveBeenCalled())
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Infantil B a las 18:00'))
    expect(actualizarPartido).toHaveBeenCalled()
  })
})

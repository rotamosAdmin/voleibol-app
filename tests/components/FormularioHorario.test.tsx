import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioHorario from '@/app/admin/horarios/FormularioHorario'
import { crearHorario } from '@/app/admin/horarios/actions'
import { comprobarSolapamientoHorarios } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/actions'
import { selectJuntoAEtiqueta, inputJuntoAEtiqueta } from './helpers/porEtiqueta'

// Migrado a Server Action en la techdebt #118: el componente llama a
// crearHorario() (app/admin/horarios/actions.ts) en vez de al SDK de
// Supabase directamente.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/horarios/actions', () => ({
  crearHorario: vi.fn(),
}))

// Issue #164: comprobarSolapamientoHorarios() (app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts,
// reutilizada aquí para el aviso "mismo equipo, otra cancha") es una Server
// Action real — sin mockear, llamarla desde un test de componente revienta
// con "cookies() called outside a request scope" (no hay petición real).
vi.mock('@/app/admin/temporadas/[id]/equipos/[equipoId]/actions', () => ({
  comprobarSolapamientoHorarios: vi.fn(),
}))

const EQUIPOS = [{ id: 'equipo-1', nombre: 'Alevín A' }]
const ENTRENADORES = [{ id: 'ent-1', nombre: 'Marta Ruiz' }]
const PABELLON = { id: 'pab-1', nombre: 'Benlliure', canchas: [{ id: 'cancha-1', nombre: 'Pista 1' }] }

function renderFormulario() {
  return render(<FormularioHorario equipos={EQUIPOS} pabellones={[PABELLON]} entrenadores={ENTRENADORES} />)
}

async function completarCampos(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.selectOptions(selectJuntoAEtiqueta('Equipo'), 'equipo-1')
  await usuario.selectOptions(selectJuntoAEtiqueta('Pabellón'), 'pab-1') // única cancha: se autoasigna
  await usuario.selectOptions(selectJuntoAEtiqueta('Día'), '2')
  fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '18:00' } })
  await usuario.selectOptions(selectJuntoAEtiqueta('Entrenador habitual'), 'ent-1')
}

describe('FormularioHorario', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(crearHorario).mockReset()
    vi.mocked(comprobarSolapamientoHorarios).mockReset().mockResolvedValue({ ok: true, existentes: [] })
  })

  it('no llama a la Server Action si faltan campos obligatorios', async () => {
    const usuario = userEvent.setup()
    renderFormulario()

    await usuario.click(screen.getByRole('button', { name: 'Añadir horario' }))

    expect(await screen.findByText('Completa equipo, pabellón/cancha, día, hora y entrenador.')).toBeInTheDocument()
    expect(crearHorario).not.toHaveBeenCalled()
  })

  it('con todos los campos completos, llama a crearHorario con el payload correcto y refresca', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await completarCampos(usuario)
    vi.mocked(crearHorario).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Añadir horario' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(crearHorario).toHaveBeenCalledWith({
      equipoId: 'equipo-1',
      canchaId: 'cancha-1',
      diaSemana: 2,
      horaInicio: '18:00',
      entrenadorId: 'ent-1',
      fusionarConId: null,
    })
  })

  it('tras crear con éxito, vacía el formulario', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await completarCampos(usuario)
    vi.mocked(crearHorario).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Añadir horario' }))

    await waitFor(() => expect(selectJuntoAEtiqueta('Equipo')).toHaveValue(''))
    expect(selectJuntoAEtiqueta('Día')).toHaveValue('')
    expect(inputJuntoAEtiqueta('Hora')).toHaveValue('')
  })

  const CONFLICTO_EQUIPO = {
    id: 'horario-pareja',
    dia_semana: 2,
    hora_inicio: '18:00:00',
    duracion_minutos: 90,
    vigente_desde: '2000-01-01',
    vigente_hasta: null,
    equipos: { nombre: 'Otro equipo' },
    motivo: 'equipo' as const,
    entrenador_habitual_id: 'ent-1',
  }

  it('issue #259: con exactamente un conflicto de equipo, pregunta con el modal de fusión', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await completarCampos(usuario)
    vi.mocked(comprobarSolapamientoHorarios).mockResolvedValue({ ok: true, existentes: [CONFLICTO_EQUIPO] })
    vi.mocked(crearHorario).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Añadir horario' }))
    await usuario.click(await screen.findByRole('button', { name: 'Es un único entrenamiento en dos pistas' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(crearHorario).toHaveBeenCalledWith(expect.objectContaining({ fusionarConId: 'horario-pareja' }))
  })

  it('issue #259: cancelar el modal de fusión no crea nada', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await completarCampos(usuario)
    vi.mocked(comprobarSolapamientoHorarios).mockResolvedValue({ ok: true, existentes: [CONFLICTO_EQUIPO] })

    await usuario.click(screen.getByRole('button', { name: 'Añadir horario' }))
    await usuario.click(await screen.findByRole('button', { name: 'Cancelar' }))

    expect(crearHorario).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('si la Server Action devuelve error, lo muestra y no refresca ni vacía el formulario', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await completarCampos(usuario)
    vi.mocked(crearHorario).mockResolvedValue({
      ok: false,
      error: 'No se ha podido crear el horario: columna no existe',
    })

    await usuario.click(screen.getByRole('button', { name: 'Añadir horario' }))

    expect(await screen.findByText('No se ha podido crear el horario: columna no existe')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
    expect(selectJuntoAEtiqueta('Equipo')).toHaveValue('equipo-1')
  })
})

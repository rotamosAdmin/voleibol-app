import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioHorario from '@/app/admin/horarios/FormularioHorario'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'
import { selectJuntoAEtiqueta, inputJuntoAEtiqueta } from './helpers/porEtiqueta'

const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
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
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('no llama a Supabase si faltan campos obligatorios', async () => {
    const usuario = userEvent.setup()
    renderFormulario()

    await usuario.click(screen.getByRole('button', { name: 'Añadir horario' }))

    expect(await screen.findByText('Completa equipo, pabellón/cancha, día, hora y entrenador.')).toBeInTheDocument()
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('con todos los campos completos, inserta el horario con el payload correcto y refresca', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await completarCampos(usuario)
    supabase.encolarFrom({ error: null })

    await usuario.click(screen.getByRole('button', { name: 'Añadir horario' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(supabase.from).toHaveBeenCalledWith('horarios_recurrentes')
    const builder = supabase.from.mock.results[0].value
    expect(builder.insert).toHaveBeenCalledWith({
      equipo_id: 'equipo-1',
      cancha_id: 'cancha-1',
      dia_semana: 2,
      hora_inicio: '18:00',
      entrenador_habitual_id: 'ent-1',
    })
  })

  it('tras crear con éxito, vacía el formulario', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await completarCampos(usuario)
    supabase.encolarFrom({ error: null })

    await usuario.click(screen.getByRole('button', { name: 'Añadir horario' }))

    await waitFor(() => expect(selectJuntoAEtiqueta('Equipo')).toHaveValue(''))
    expect(selectJuntoAEtiqueta('Día')).toHaveValue('')
    expect(inputJuntoAEtiqueta('Hora')).toHaveValue('')
  })

  it('si Supabase devuelve error, lo muestra y no refresca ni vacía el formulario', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await completarCampos(usuario)
    supabase.encolarFrom({ error: { message: 'columna no existe' } })

    await usuario.click(screen.getByRole('button', { name: 'Añadir horario' }))

    expect(await screen.findByText('No se ha podido crear el horario: columna no existe')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
    expect(selectJuntoAEtiqueta('Equipo')).toHaveValue('equipo-1')
  })
})

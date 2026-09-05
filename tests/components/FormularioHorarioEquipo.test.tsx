import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioHorarioEquipo from '@/app/admin/equipos/[id]/FormularioHorarioEquipo'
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

function renderFormulario(pabellones = [PABELLON_UNA_CANCHA, PABELLON_DOS_CANCHAS]) {
  return render(
    <FormularioHorarioEquipo
      equipoId="equipo-1"
      pabellones={pabellones}
      entrenadores={ENTRENADORES}
      entrenadorPrincipalId={null}
    />
  )
}

async function abrirFormulario(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(screen.getByRole('button', { name: /Añadir horario planificado/ }))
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
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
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
    supabase.encolarFrom({ data: [], error: null }) // comprobación de solape: sin conflictos
    supabase.encolarFrom({ data: null, error: null }) // insert

    await usuario.click(screen.getByRole('button', { name: 'Crear' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    const payloadInsertado = supabase.from.mock.results[1].value.insert.mock.calls[0][0]
    expect(payloadInsertado.cancha_id).toBe('cancha-1')
  })

  it('al fijar la hora de inicio sin hora de fin todavía, sugiere +90 minutos', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await abrirFormulario(usuario)

    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '18:00' } })

    expect(inputJuntoAEtiqueta('Hora fin')).toHaveValue('19:30')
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
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('si hay un horario que se solapa en la misma cancha, muestra el conflicto y no crea el horario', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await abrirFormulario(usuario)
    await elegirPabellonYEntrenador(usuario, 'pab-1')
    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '18:00' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '19:30' } })

    supabase.encolarFrom({
      data: [
        {
          id: 'horario-existente',
          dia_semana: 1,
          hora_inicio: '18:30:00',
          duracion_minutos: 60,
          vigente_desde: '2000-01-01',
          vigente_hasta: null,
          equipos: { nombre: 'Alevín A' },
        },
      ],
      error: null,
    })

    await usuario.click(screen.getByRole('button', { name: 'Crear' }))

    expect(await screen.findByText(/se solapa con Alevín A/)).toBeInTheDocument()
    // Solo se ha consultado disponibilidad — nunca se ha llegado al insert.
    expect(supabase.from).toHaveBeenCalledTimes(1)
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('camino feliz: crea el horario con los datos del formulario y refresca', async () => {
    const usuario = userEvent.setup()
    renderFormulario()
    await abrirFormulario(usuario)
    await elegirPabellonYEntrenador(usuario, 'pab-1')
    fireEvent.change(inputJuntoAEtiqueta('Hora'), { target: { value: '18:00' } })
    fireEvent.change(inputJuntoAEtiqueta('Hora fin'), { target: { value: '19:30' } })

    supabase.encolarFrom({ data: [], error: null }) // sin conflictos
    supabase.encolarFrom({ data: null, error: null }) // insert

    await usuario.click(screen.getByRole('button', { name: 'Crear' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    const segundaLlamadaFrom = supabase.from.mock.results[1].value
    expect(segundaLlamadaFrom.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        equipo_id: 'equipo-1',
        cancha_id: 'cancha-1',
        dia_semana: 1,
        hora_inicio: '18:00',
        duracion_minutos: 90,
        entrenador_habitual_id: 'ent-1',
      })
    )
  })
})

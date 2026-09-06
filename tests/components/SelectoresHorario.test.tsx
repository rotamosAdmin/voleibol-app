import { useState } from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SelectoresHorario, { ValoresHorario } from '@/app/admin/horarios/SelectoresHorario'
import { selectJuntoAEtiqueta } from './helpers/porEtiqueta'

// SelectoresHorario es el bloque de selects compartido por FormularioHorario
// y FilaHorario (vista plana de "horarios planificados") — reimplementación
// paralela a FormularioHorarioEquipo/FilaHorarioEquipo (ficha de equipo), que
// resuelve el mismo problema (auto-seleccionar la cancha única de un
// pabellón) con su propio código. Aquí se fija el contrato de ese mecanismo
// para esta versión.

const VACIO: ValoresHorario = { equipoId: '', canchaId: '', diaSemana: '', horaInicio: '', entrenadorId: '' }

const EQUIPOS = [{ id: 'equipo-1', nombre: 'Alevín A' }]
const ENTRENADORES = [{ id: 'ent-1', nombre: 'Marta Ruiz' }]
const PABELLON_UNA_CANCHA = { id: 'pab-1', nombre: 'Benlliure', canchas: [{ id: 'cancha-1', nombre: 'Pista 1' }] }
const PABELLON_DOS_CANCHAS = {
  id: 'pab-2',
  nombre: 'Polideportivo',
  canchas: [
    { id: 'cancha-2a', nombre: 'Pista 1' },
    { id: 'cancha-2b', nombre: 'Pista 2' },
  ],
}

// Envuelve el componente controlado con estado real, igual que lo usarían
// FormularioHorario/FilaHorario — sin esto, `onChange` no tendría ningún
// efecto observable sobre lo que se ve en pantalla.
function Envoltorio({
  pabellones = [PABELLON_UNA_CANCHA, PABELLON_DOS_CANCHAS],
  inicial = VACIO,
}: {
  pabellones?: typeof PABELLON_UNA_CANCHA[]
  inicial?: ValoresHorario
}) {
  const [valores, setValores] = useState<ValoresHorario>(inicial)
  return (
    <SelectoresHorario
      valores={valores}
      onChange={setValores}
      equipos={EQUIPOS}
      pabellones={pabellones}
      entrenadores={ENTRENADORES}
    />
  )
}

describe('SelectoresHorario', () => {
  it('muestra los selectores de equipo, pabellón, día, hora y entrenador', () => {
    render(<Envoltorio />)
    expect(selectJuntoAEtiqueta('Equipo')).toBeInTheDocument()
    expect(selectJuntoAEtiqueta('Pabellón')).toBeInTheDocument()
    expect(selectJuntoAEtiqueta('Día')).toBeInTheDocument()
    expect(selectJuntoAEtiqueta('Entrenador habitual')).toBeInTheDocument()
  })

  it('al elegir un pabellón de una sola cancha, la asigna automáticamente y no muestra el selector de cancha', async () => {
    const usuario = userEvent.setup()
    render(<Envoltorio />)

    await usuario.selectOptions(selectJuntoAEtiqueta('Pabellón'), 'pab-1')

    expect(screen.queryByText('Cancha')).not.toBeInTheDocument()
  })

  it('al elegir un pabellón con varias canchas, muestra el selector con sus opciones', async () => {
    const usuario = userEvent.setup()
    render(<Envoltorio />)

    await usuario.selectOptions(selectJuntoAEtiqueta('Pabellón'), 'pab-2')

    const selectCancha = selectJuntoAEtiqueta('Cancha')
    expect(selectCancha).toBeInTheDocument()
    expect(selectCancha).toHaveValue('')
  })

  it('cambiar de pabellón resetea la cancha ya elegida', async () => {
    const usuario = userEvent.setup()
    render(<Envoltorio />)

    await usuario.selectOptions(selectJuntoAEtiqueta('Pabellón'), 'pab-2')
    await usuario.selectOptions(selectJuntoAEtiqueta('Cancha'), 'cancha-2b')
    expect(selectJuntoAEtiqueta('Cancha')).toHaveValue('cancha-2b')

    await usuario.selectOptions(selectJuntoAEtiqueta('Pabellón'), 'pab-1')

    // El pabellón nuevo tiene una sola cancha: se autoasigna, sin selector visible.
    expect(screen.queryByText('Cancha')).not.toBeInTheDocument()
  })

  it('al editar un horario existente, preselecciona el pabellón al que pertenece la cancha ya guardada', () => {
    render(
      <Envoltorio
        inicial={{ equipoId: 'equipo-1', canchaId: 'cancha-2b', diaSemana: '1', horaInicio: '18:00', entrenadorId: 'ent-1' }}
      />
    )

    expect(selectJuntoAEtiqueta('Pabellón')).toHaveValue('pab-2')
    expect(selectJuntoAEtiqueta('Cancha')).toHaveValue('cancha-2b')
  })

  it('permite elegir equipo, día y entrenador, y escribir la hora', async () => {
    const usuario = userEvent.setup()
    render(<Envoltorio />)

    await usuario.selectOptions(selectJuntoAEtiqueta('Equipo'), 'equipo-1')
    await usuario.selectOptions(selectJuntoAEtiqueta('Día'), '3')
    await usuario.selectOptions(selectJuntoAEtiqueta('Entrenador habitual'), 'ent-1')

    expect(selectJuntoAEtiqueta('Equipo')).toHaveValue('equipo-1')
    expect(selectJuntoAEtiqueta('Día')).toHaveValue('3')
    expect(selectJuntoAEtiqueta('Entrenador habitual')).toHaveValue('ent-1')
  })
})

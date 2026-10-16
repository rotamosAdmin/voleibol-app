import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import EdicionLigaExplorer from '@/app/admin/ligas/EdicionLigaExplorer'
import type { CabeceraEdicion, PabellonClubOpcion, PabellonLiga, ParticipanteLiga } from '@/lib/ligas/edicionLiga'

// Feature #829: pantalla de una edición de liga (participantes y pabellones).
// Las Server Actions y el router se simulan.

const refrescar = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refrescar, push: vi.fn() }) }))

const acciones = {
  anadirParticipantePropioLiga: vi.fn(),
  guardarParticipanteExternoLiga: vi.fn(),
  quitarParticipanteLiga: vi.fn(),
  anadirPabellonDelClubLiga: vi.fn(),
  guardarPabellonExternoLiga: vi.fn(),
  quitarPabellonDeLiga: vi.fn(),
}
vi.mock('@/app/admin/ligas/actions', () => ({
  anadirParticipantePropioLiga: (...a: unknown[]) => acciones.anadirParticipantePropioLiga(...a),
  guardarParticipanteExternoLiga: (...a: unknown[]) => acciones.guardarParticipanteExternoLiga(...a),
  quitarParticipanteLiga: (...a: unknown[]) => acciones.quitarParticipanteLiga(...a),
  anadirPabellonDelClubLiga: (...a: unknown[]) => acciones.anadirPabellonDelClubLiga(...a),
  guardarPabellonExternoLiga: (...a: unknown[]) => acciones.guardarPabellonExternoLiga(...a),
  quitarPabellonDeLiga: (...a: unknown[]) => acciones.quitarPabellonDeLiga(...a),
}))

const EDICION: CabeceraEdicion = {
  id: 'e-1',
  ligaId: 'liga-1',
  ligaNombre: 'Liga de adultos',
  temporadaId: 't-1',
  temporadaNombre: '2026-2027',
  cerrada: false,
}

const PARTICIPANTES: ParticipanteLiga[] = [
  { id: 'p-1', nombre: 'ADULTOS 1', clubNombre: 'Club Voleibol Collado Villalba', equipoId: 'eq-1', propio: true },
  { id: 'p-2', nombre: 'Club X 1', clubNombre: 'Club X', equipoId: null, propio: false },
]

const PABELLONES: PabellonLiga[] = [
  { id: 'b-1', nombre: 'Pabellón Municipal', direccion: 'Calle Mayor 1', canchas: ['Pista A', 'Pista B'], pabellonId: 'pab-1', delClub: true },
  { id: 'b-2', nombre: 'Pabellón Norte', direccion: 'Calle Sur 2', canchas: ['Cancha 1', 'Cancha 2'], pabellonId: null, delClub: false },
]

const PABELLONES_CLUB: PabellonClubOpcion[] = [
  { id: 'pab-1', nombre: 'Pabellón Municipal', canchas: [{ id: 'c-1', nombre: 'Pista A' }, { id: 'c-2', nombre: 'Pista B' }] },
]

function pantalla(props: Partial<Parameters<typeof EdicionLigaExplorer>[0]> = {}) {
  return render(
    <EdicionLigaExplorer
      edicion={EDICION}
      pestana="participantes"
      participantes={PARTICIPANTES}
      equiposDisponibles={[{ id: 'eq-2', nombre: 'ADULTOS 2' }]}
      pabellones={PABELLONES}
      pabellonesClub={PABELLONES_CLUB}
      {...props}
    />
  )
}

beforeEach(() => {
  Object.values(acciones).forEach((accion) => accion.mockReset())
  refrescar.mockReset()
})

describe('EdicionLigaExplorer · participantes', () => {
  it('lista propios y externos con su club y origen, y enlaza las pestañas', () => {
    pantalla()

    expect(screen.getByRole('heading', { name: 'Liga de adultos' })).toBeInTheDocument()
    expect(screen.getByText('ADULTOS 1')).toBeInTheDocument()
    expect(screen.getByText('Club X')).toBeInTheDocument()
    expect(screen.getByText('Del club')).toBeInTheDocument()
    expect(screen.getByText('Externo')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Pabellones/ })).toHaveAttribute('href', '/admin/ligas/liga-1/t-1?pestana=pabellones')
    expect(screen.getByRole('link', { name: /Torneos y ligas/ })).toHaveAttribute('href', '/admin/ligas')
  })

  it('un equipo propio solo se quita; un externo también se edita', () => {
    pantalla()

    expect(screen.queryByRole('button', { name: 'Editar ADULTOS 1' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Quitar ADULTOS 1 de la liga' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar Club X 1' })).toBeInTheDocument()
  })

  it('sin participantes muestra el estado vacío', () => {
    pantalla({ participantes: [] })
    expect(screen.getByText('Sin participantes')).toBeInTheDocument()
  })

  it('añade un equipo propio elegido entre los disponibles', async () => {
    acciones.anadirParticipantePropioLiga.mockResolvedValue({ ok: true })
    pantalla()

    fireEvent.click(screen.getAllByRole('button', { name: /Añadir participante/ })[0])
    expect(screen.getByLabelText('Equipo *')).toHaveValue('eq-2')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(acciones.anadirParticipantePropioLiga).toHaveBeenCalledWith('e-1', 'eq-2'))
    await waitFor(() => expect(refrescar).toHaveBeenCalled())
    expect(screen.getByText('Participante añadido.')).toBeInTheDocument()
  })

  it('un externo sin club no se envía y avisa junto al campo', async () => {
    pantalla()

    fireEvent.click(screen.getAllByRole('button', { name: /Añadir participante/ })[0])
    fireEvent.change(screen.getByLabelText('Tipo de equipo *'), { target: { value: 'externo' } })
    fireEvent.change(screen.getByLabelText('Nombre del equipo *'), { target: { value: 'Club Z 1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('El club es obligatorio.')).toBeInTheDocument()
    expect(acciones.guardarParticipanteExternoLiga).not.toHaveBeenCalled()
  })

  it('si el servidor rechaza quitar a un participante con partidos, muestra el motivo', async () => {
    acciones.quitarParticipanteLiga.mockResolvedValue({ ok: false, error: 'No se puede quitar un participante que ya tiene partidos.' })
    pantalla()

    fireEvent.click(screen.getByRole('button', { name: 'Quitar Club X 1 de la liga' }))
    fireEvent.click(screen.getByRole('button', { name: 'Quitar' }))

    expect(await screen.findByText('No se puede quitar un participante que ya tiene partidos.')).toBeInTheDocument()
    expect(acciones.quitarParticipanteLiga).toHaveBeenCalledWith('p-2')
    expect(refrescar).not.toHaveBeenCalled()
  })

  it('en una temporada cerrada no hay altas ni acciones', () => {
    pantalla({ edicion: { ...EDICION, cerrada: true } })

    expect(screen.queryByRole('button', { name: /Añadir participante/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Quitar/ })).not.toBeInTheDocument()
    expect(screen.getByText(/solo consulta/)).toBeInTheDocument()
  })
})

describe('EdicionLigaExplorer · pabellones', () => {
  it('lista pabellones del club y externos con sus canchas', () => {
    pantalla({ pestana: 'pabellones' })

    expect(screen.getByText('Pabellón Municipal')).toBeInTheDocument()
    expect(screen.getByText('Pista A · Pista B')).toBeInTheDocument()
    expect(screen.getByText('Pabellón Norte')).toBeInTheDocument()
    expect(screen.getByText('Cancha 1 · Cancha 2')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar Pabellón Municipal' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar Pabellón Norte' })).toBeInTheDocument()
  })

  it('sin pabellones muestra el estado vacío', () => {
    pantalla({ pestana: 'pabellones', pabellones: [] })
    expect(screen.getByText('Sin pabellones')).toBeInTheDocument()
  })

  it('añade un pabellón del club con sus dos primeras canchas por defecto', async () => {
    acciones.anadirPabellonDelClubLiga.mockResolvedValue({ ok: true })
    pantalla({ pestana: 'pabellones' })

    fireEvent.click(screen.getAllByRole('button', { name: /Añadir pabellón/ })[0])
    expect(screen.getByLabelText('Pabellón *')).toHaveValue('pab-1')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(acciones.anadirPabellonDelClubLiga).toHaveBeenCalledWith('e-1', 'pab-1', 'c-1', 'c-2'))
    await waitFor(() => expect(refrescar).toHaveBeenCalled())
  })

  it('un pabellón externo propone «Cancha 1» y «Cancha 2» y exige nombre y dirección', async () => {
    acciones.guardarPabellonExternoLiga.mockResolvedValue({ ok: true })
    pantalla({ pestana: 'pabellones' })

    fireEvent.click(screen.getAllByRole('button', { name: /Añadir pabellón/ })[0])
    fireEvent.change(screen.getByLabelText('Tipo de pabellón *'), { target: { value: 'externo' } })
    expect(screen.getByLabelText('Primera cancha *')).toHaveValue('Cancha 1')
    expect(screen.getByLabelText('Segunda cancha *')).toHaveValue('Cancha 2')

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('El nombre es obligatorio.')).toBeInTheDocument()
    expect(screen.getByText('La dirección es obligatoria.')).toBeInTheDocument()
    expect(acciones.guardarPabellonExternoLiga).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Nombre *'), { target: { value: 'Pabellón Este' } })
    fireEvent.change(screen.getByLabelText('Dirección *'), { target: { value: 'Calle Este 3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() =>
      expect(acciones.guardarPabellonExternoLiga).toHaveBeenCalledWith('e-1', null, {
        nombre: 'Pabellón Este',
        direccion: 'Calle Este 3',
        cancha1Nombre: 'Cancha 1',
        cancha2Nombre: 'Cancha 2',
      })
    )
  })

  it('quitar un pabellón del club aclara que el pabellón no se borra', () => {
    pantalla({ pestana: 'pabellones' })

    fireEvent.click(screen.getByRole('button', { name: 'Quitar Pabellón Municipal de la liga' }))
    expect(screen.getByText(/El pabellón del club no se borra/)).toBeInTheDocument()
  })
})

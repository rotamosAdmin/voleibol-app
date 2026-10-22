import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import EdicionLigaExplorer from '@/app/admin/ligas/EdicionLigaExplorer'
import type { CabeceraEdicion, PabellonClubOpcion, PabellonLiga, ParticipanteLiga } from '@/lib/ligas/edicionLiga'
import type { ClubLiga } from '@/lib/ligas/clubesLiga'
import type { JornadaVista } from '@/lib/ligas/jornadasLigaDb'
import { calcularClasificacion } from '@/lib/ligas/clasificacion'
import type { ClasificacionEdicion } from '@/lib/ligas/clasificacionDb'

// Feature #829: pantalla de una edición de liga (participantes y pabellones).
// Las Server Actions y el router se simulan.

const refrescar = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refrescar, push: vi.fn() }) }))

const acciones = {
  anadirParticipantePropioLiga: vi.fn(),
  anadirEquipoDeClubLiga: vi.fn(),
  renombrarEquipoDeClubLiga: vi.fn(),
  guardarClubLiga: vi.fn(),
  eliminarClubDeLiga: vi.fn(),
  eliminarPartidoDeLiga: vi.fn(),
  guardarParticipanteExternoLiga: vi.fn(),
  quitarParticipanteLiga: vi.fn(),
  anadirPabellonDelClubLiga: vi.fn(),
  guardarPabellonExternoLiga: vi.fn(),
  quitarPabellonDeLiga: vi.fn(),
  eliminarJornadaLiga: vi.fn(),
  proponerJornadaLiga: vi.fn(),
  confirmarJornadaLiga: vi.fn(),
  fijarSorteoLiga: vi.fn(),
}
vi.mock('@/app/admin/ligas/edicionLigaActions', () => ({
  anadirParticipantePropioLiga: (...a: unknown[]) => acciones.anadirParticipantePropioLiga(...a),
  anadirEquipoDeClubLiga: (...a: unknown[]) => acciones.anadirEquipoDeClubLiga(...a),
  renombrarEquipoDeClubLiga: (...a: unknown[]) => acciones.renombrarEquipoDeClubLiga(...a),
  guardarParticipanteExternoLiga: (...a: unknown[]) => acciones.guardarParticipanteExternoLiga(...a),
  quitarParticipanteLiga: (...a: unknown[]) => acciones.quitarParticipanteLiga(...a),
  anadirPabellonDelClubLiga: (...a: unknown[]) => acciones.anadirPabellonDelClubLiga(...a),
  guardarPabellonExternoLiga: (...a: unknown[]) => acciones.guardarPabellonExternoLiga(...a),
  quitarPabellonDeLiga: (...a: unknown[]) => acciones.quitarPabellonDeLiga(...a),
}))
vi.mock('@/app/admin/ligas/clubesLigaActions', () => ({
  guardarClubLiga: (...a: unknown[]) => acciones.guardarClubLiga(...a),
  eliminarClubDeLiga: (...a: unknown[]) => acciones.eliminarClubDeLiga(...a),
}))
vi.mock('@/app/admin/ligas/jornadasLigaActions', () => ({
  eliminarPartidoDeLiga: (...a: unknown[]) => acciones.eliminarPartidoDeLiga(...a),
  eliminarJornadaLiga: (...a: unknown[]) => acciones.eliminarJornadaLiga(...a),
  proponerJornadaLiga: (...a: unknown[]) => acciones.proponerJornadaLiga(...a),
  confirmarJornadaLiga: (...a: unknown[]) => acciones.confirmarJornadaLiga(...a),
  fijarSorteoLiga: (...a: unknown[]) => acciones.fijarSorteoLiga(...a),
}))

const guardarArbitros = vi.fn()
vi.mock('@/app/admin/ligas/arbitrosActions', () => ({
  guardarArbitrosDelObjetivoLiga: (...a: unknown[]) => guardarArbitros(...a),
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
  { id: 'p-1', nombre: 'ADULTOS 1', clubNombre: 'Club Voleibol Collado Villalba', ligaClubId: 1, equipoId: 'eq-1', propio: true },
  { id: 'p-2', nombre: 'Club X 1', clubNombre: 'Club X', ligaClubId: 2, equipoId: null, propio: false },
]

const PABELLONES: PabellonLiga[] = [
  { id: 'b-1', nombre: 'Pabellón Municipal', direccion: 'Calle Mayor 1', canchas: ['Pista A', 'Pista B'], pabellonId: 'pab-1', delClub: true },
  { id: 'b-2', nombre: 'Pabellón Norte', direccion: 'Calle Sur 2', canchas: ['Cancha 1', 'Cancha 2'], pabellonId: null, delClub: false },
]

const PABELLONES_CLUB: PabellonClubOpcion[] = [
  { id: 'pab-1', nombre: 'Pabellón Municipal', canchas: [{ id: 'c-1', nombre: 'Pista A' }, { id: 'c-2', nombre: 'Pista B' }] },
]

const CLUBES: ClubLiga[] = [
  { id: 1, nombre: 'Club Voleibol Collado Villalba', escudoUrl: null, contactoPersona: null, contactoEmail: null, contactoNotas: null, propio: true },
  { id: 2, nombre: 'Club X', escudoUrl: 'https://x/escudo.png', contactoPersona: 'Ana', contactoEmail: 'ana@clubx.es', contactoNotas: 'Web clubx.es', propio: false },
]

const SIN_CLASIFICACION: ClasificacionEdicion = { filas: [], partidosJugados: 0, setsPartido: 3 }

/** Clasificación con A y B empatados en todo (sin partido entre ellos) y C y D igual. */
function clasificacionConEmpate(): ClasificacionEdicion {
  const sets = [
    { local: 25, visitante: 20 },
    { local: 25, visitante: 20 },
  ]
  const partidos = [
    { localId: 'p-1', visitanteId: 'p-3', setsLocal: 2, setsVisitante: 0, sets },
    { localId: 'p-2', visitanteId: 'p-4', setsLocal: 2, setsVisitante: 0, sets },
  ]
  const nombres: Record<string, string> = { 'p-1': 'ADULTOS 1', 'p-2': 'Club X 1', 'p-3': 'Club Y 1', 'p-4': 'Club Z 1' }
  const filas = calcularClasificacion(Object.keys(nombres), partidos).map((f) => ({
    ...f,
    nombre: nombres[f.participanteId],
    clubNombre: 'Club',
    propio: f.participanteId === 'p-1',
  }))
  return { filas, partidosJugados: 2, setsPartido: 3 }
}

function pantalla(props: Partial<Parameters<typeof EdicionLigaExplorer>[0]> = {}) {
  return render(
    <EdicionLigaExplorer
      edicion={EDICION}
      pestana="participantes"
      clubes={CLUBES}
      participantes={PARTICIPANTES}
      equiposDisponibles={[{ id: 'eq-2', nombre: 'ADULTOS 2' }]}
      pabellones={PABELLONES}
      pabellonesClub={PABELLONES_CLUB}
      jornadas={[]}
      partidosLiga={[]}
      yaCruzados={[]}
      duracionPartidoMin={60}
      clasificacion={SIN_CLASIFICACION}
      arbitros={[]}
      asignaciones={[]}
      {...props}
    />
  )
}

beforeEach(() => {
  Object.values(acciones).forEach((accion) => accion.mockReset())
  refrescar.mockReset()
})

describe('EdicionLigaExplorer · clubs participantes', () => {
  it('lista cada club con su escudo, contacto, Id y equipos, y enlaza las pestañas', () => {
    pantalla()

    expect(screen.getByRole('heading', { name: 'Liga de adultos' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Club Voleibol Collado Villalba' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Club X' })).toBeInTheDocument()
    expect(screen.getByText('ADULTOS 1')).toBeInTheDocument()
    expect(screen.getByText('Club X 1')).toBeInTheDocument()
    expect(screen.getByAltText('Escudo de Club X')).toHaveAttribute('src', 'https://x/escudo.png')
    expect(screen.getByText(/Id del club: 2 · Ana · ana@clubx.es · Web clubx\.es/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Pabellones/ })).toHaveAttribute('href', '/admin/ligas/liga-1/t-1?pestana=pabellones')
    expect(screen.getByRole('link', { name: /Torneos y ligas/ })).toHaveAttribute('href', '/admin/ligas')
  })

  it('el club propio es de solo lectura; uno externo se edita y se borra', () => {
    pantalla()

    expect(screen.queryByRole('button', { name: 'Editar Club Voleibol Collado Villalba' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Borrar Club Voleibol Collado Villalba' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar Club X' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Borrar Club X' })).toBeInTheDocument()
  })

  it('un equipo propio solo se quita; un externo también se edita', () => {
    pantalla()

    expect(screen.queryByRole('button', { name: 'Editar ADULTOS 1' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Quitar ADULTOS 1 de la liga' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar Club X 1' })).toBeInTheDocument()
  })

  it('un club sin equipos lo indica', () => {
    pantalla({ participantes: [PARTICIPANTES[0]] })
    expect(screen.getByText('Sin equipos en esta edición.')).toBeInTheDocument()
  })

  it('añade un equipo del club propio elegido entre los disponibles', async () => {
    acciones.anadirParticipantePropioLiga.mockResolvedValue({ ok: true })
    pantalla()

    fireEvent.click(screen.getAllByRole('button', { name: /Añadir equipo/ })[0])
    expect(screen.getByLabelText('Equipo *')).toHaveValue('eq-2')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(acciones.anadirParticipantePropioLiga).toHaveBeenCalledWith('e-1', 'eq-2'))
    await waitFor(() => expect(refrescar).toHaveBeenCalled())
    expect(screen.getByText('Equipo añadido.')).toBeInTheDocument()
  })

  it('un equipo externo se crea dentro de su club, sin teclear el club', async () => {
    acciones.anadirEquipoDeClubLiga.mockResolvedValue({ ok: true })
    pantalla()

    fireEvent.click(screen.getAllByRole('button', { name: /Añadir equipo/ })[1])
    expect(screen.queryByLabelText('Club *')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('El nombre del equipo es obligatorio.')).toBeInTheDocument()
    expect(acciones.anadirEquipoDeClubLiga).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Nombre del equipo *'), { target: { value: 'Club X 2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(acciones.anadirEquipoDeClubLiga).toHaveBeenCalledWith('e-1', 2, 'Club X 2'))
  })

  it('renombra un equipo externo', async () => {
    acciones.renombrarEquipoDeClubLiga.mockResolvedValue({ ok: true })
    pantalla()

    fireEvent.click(screen.getByRole('button', { name: 'Editar Club X 1' }))
    fireEvent.change(screen.getByLabelText('Nombre del equipo *'), { target: { value: 'Club X A' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(acciones.renombrarEquipoDeClubLiga).toHaveBeenCalledWith('e-1', 2, 'p-2', 'Club X A'))
  })

  it('«Añadir club» abre el formulario con escudo y contacto opcional, y exige solo el nombre', async () => {
    pantalla()

    fireEvent.click(screen.getByRole('button', { name: '+ Añadir club' }))
    expect(screen.getByLabelText('Persona de contacto')).toBeInTheDocument()
    expect(screen.getByLabelText('Email de contacto')).toBeInTheDocument()
    expect(screen.getByLabelText('Notas o web')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('El nombre del club es obligatorio.')).toBeInTheDocument()
    expect(acciones.guardarClubLiga).not.toHaveBeenCalled()
  })

  it('guarda un club solo con el nombre', async () => {
    acciones.guardarClubLiga.mockResolvedValue({ ok: true })
    pantalla()

    fireEvent.click(screen.getByRole('button', { name: '+ Añadir club' }))
    fireEvent.change(screen.getByLabelText('Nombre del club *'), { target: { value: 'Club Z' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(acciones.guardarClubLiga).toHaveBeenCalledTimes(1))
    const [edicionId, clubId, formData] = acciones.guardarClubLiga.mock.calls[0] as [string, number | null, FormData]
    expect(edicionId).toBe('e-1')
    expect(clubId).toBeNull()
    expect(formData.get('nombre')).toBe('Club Z')
    await waitFor(() => expect(refrescar).toHaveBeenCalled())
  })

  it('un email mal escrito avisa junto al campo', async () => {
    pantalla()

    fireEvent.click(screen.getByRole('button', { name: '+ Añadir club' }))
    fireEvent.change(screen.getByLabelText('Nombre del club *'), { target: { value: 'Club Z' } })
    fireEvent.change(screen.getByLabelText('Email de contacto'), { target: { value: 'no-es-email' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Introduce un email válido.')).toBeInTheDocument()
    expect(acciones.guardarClubLiga).not.toHaveBeenCalled()
  })

  it('borra un club tras confirmar y muestra el motivo si el servidor lo rechaza', async () => {
    acciones.eliminarClubDeLiga.mockResolvedValue({ ok: false, error: 'No se puede borrar un club con equipos en la liga. Quita antes sus equipos.' })
    pantalla()

    fireEvent.click(screen.getByRole('button', { name: 'Borrar Club X' }))
    fireEvent.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(await screen.findByText(/No se puede borrar un club con equipos/)).toBeInTheDocument()
    expect(acciones.eliminarClubDeLiga).toHaveBeenCalledWith('e-1', 2)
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

    expect(screen.queryByRole('button', { name: /Añadir club/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Añadir equipo/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Quitar/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Borrar/ })).not.toBeInTheDocument()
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

const JORNADA: JornadaVista = {
  id: 'j-1',
  numero: 1,
  fecha: '2026-11-07',
  ligaPabellonId: 'b-1',
  pabellonNombre: 'Pabellón Municipal',
  canchas: ['Pista A', 'Pista B'],
  horaInicio: '10:00',
  duracionMin: 60,
  partidosPorEquipo: 2,
  equipoIds: ['p-1', 'p-2'],
  partidos: [
    { id: 'lp-1', localId: 'p-1', visitanteId: 'p-2', localNombre: 'ADULTOS 1', visitanteNombre: 'Club X 1', cancha: 1, franja: 0, hora: '10:00', estado: 'pendiente' },
  ],
}

// Feature #830: pestaña Jornadas.
describe('EdicionLigaExplorer · jornadas', () => {
  it('sin jornadas muestra el estado vacío con el alta', () => {
    pantalla({ pestana: 'jornadas' })

    expect(screen.getByText('Sin jornadas')).toBeInTheDocument()
    // El de la cabecera y el del estado vacío.
    expect(screen.getAllByRole('button', { name: /Añadir jornada/ })).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'Jornadas' })).toHaveAttribute('href', '/admin/ligas/liga-1/t-1?pestana=jornadas')
  })

  it('sin pabellones o con menos de dos participantes explica qué falta y no ofrece el alta', () => {
    pantalla({ pestana: 'jornadas', pabellones: [] })

    expect(screen.getByText(/hacen falta al menos dos participantes y un pabellón/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Añadir jornada/ })).not.toBeInTheDocument()
  })

  it('lista cada jornada con sus datos y sus partidos', () => {
    pantalla({ pestana: 'jornadas', jornadas: [JORNADA] })

    expect(screen.getByRole('heading', { name: 'Jornada 1' })).toBeInTheDocument()
    expect(screen.getByText(/Pabellón Municipal · 10:00 · 60 min · 2 partidos por equipo/)).toBeInTheDocument()
    expect(screen.getByText('Pista A')).toBeInTheDocument()
    expect(screen.getByText('ADULTOS 1')).toBeInTheDocument()
    expect(screen.getByText('Club X 1')).toBeInTheDocument()
  })

  it('elimina una jornada tras confirmar', async () => {
    acciones.eliminarJornadaLiga.mockResolvedValue({ ok: true })
    pantalla({ pestana: 'jornadas', jornadas: [JORNADA] })

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar la jornada 1' }))
    expect(screen.getByText(/Se borran sus partidos/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar' }))

    await waitFor(() => expect(acciones.eliminarJornadaLiga).toHaveBeenCalledWith('j-1'))
    await waitFor(() => expect(refrescar).toHaveBeenCalled())
    expect(screen.getByText('Jornada eliminada.')).toBeInTheDocument()
  })

  it('en una temporada cerrada es de solo consulta', () => {
    pantalla({ pestana: 'jornadas', jornadas: [JORNADA], edicion: { ...EDICION, cerrada: true } })

    expect(screen.queryByRole('button', { name: /Añadir jornada/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Eliminar la jornada 1' })).not.toBeInTheDocument()
  })
})

// Feature #875: árbitros de la edición, de cada jornada y de cada partido.
describe('EdicionLigaExplorer · árbitros', () => {
  const ARBITROS = [
    { personaId: 'a-1', nombre: 'Ana Árbitra' },
    { personaId: 'a-2', nombre: 'Beto Referee' },
  ]
  const ASIGNACIONES = [
    { id: 'as-1', personaId: 'a-1', nombre: 'Ana Árbitra', nivel: 'edicion' as const, jornadaId: null, partidoId: null },
    { id: 'as-2', personaId: 'a-2', nombre: 'Beto Referee', nivel: 'jornada' as const, jornadaId: 'j-1', partidoId: null },
  ]

  it('muestra los árbitros de la edición y de cada partido (edición + jornada + partido)', () => {
    pantalla({ pestana: 'jornadas', jornadas: [JORNADA], arbitros: ARBITROS, asignaciones: ASIGNACIONES })

    expect(screen.getByText((_, el) => el?.tagName === 'P' && !!el.textContent?.startsWith('Ana Árbitra') && el.textContent.includes('Árbitros de la edición'))).toBeInTheDocument()
    // Árbitros propios de la jornada y árbitros efectivos del partido.
    expect(screen.getByText('Ana Árbitra, Beto Referee')).toBeInTheDocument()
  })

  it('sin árbitros lo dice', () => {
    pantalla({ pestana: 'jornadas', jornadas: [JORNADA], arbitros: ARBITROS })

    expect(screen.getByText(/Sin árbitros de toda la edición/)).toBeInTheDocument()
    expect(screen.getByText(/Sin árbitros propios de la jornada/)).toBeInTheDocument()
  })

  it('asigna los árbitros de la edición completa', async () => {
    guardarArbitros.mockResolvedValue({ ok: true })
    pantalla({ pestana: 'jornadas', jornadas: [JORNADA], arbitros: ARBITROS, asignaciones: ASIGNACIONES })

    fireEvent.click(screen.getByRole('button', { name: 'Árbitros de la edición' }))
    fireEvent.click(screen.getByLabelText('Beto Referee'))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(guardarArbitros).toHaveBeenCalledWith('edicion', 'e-1', ['a-1', 'a-2']))
    await waitFor(() => expect(refrescar).toHaveBeenCalled())
    expect(screen.getByText('Árbitros guardados.')).toBeInTheDocument()
  })

  it('asigna los de una jornada y enseña aparte los que la cubren por la edición', async () => {
    guardarArbitros.mockResolvedValue({ ok: true })
    pantalla({ pestana: 'jornadas', jornadas: [JORNADA], arbitros: ARBITROS, asignaciones: ASIGNACIONES })

    fireEvent.click(screen.getByRole('button', { name: 'Árbitros' }))
    expect(screen.getByText('Ana Árbitra · Edición completa')).toBeInTheDocument()
    expect(screen.getByLabelText('Beto Referee')).toBeChecked()
    fireEvent.click(screen.getByLabelText('Beto Referee'))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(guardarArbitros).toHaveBeenCalledWith('jornada', 'j-1', []))
  })

  it('asigna los de un partido', async () => {
    guardarArbitros.mockResolvedValue({ ok: true })
    pantalla({ pestana: 'jornadas', jornadas: [JORNADA], arbitros: ARBITROS, asignaciones: ASIGNACIONES })

    fireEvent.click(screen.getByRole('button', { name: 'Árbitros del partido ADULTOS 1 - Club X 1' }))
    expect(screen.getByText('Beto Referee · Jornada 1')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Ana Árbitra'))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(guardarArbitros).toHaveBeenCalledWith('partido', 'lp-1', ['a-1']))
  })

  it('en una temporada cerrada se ven pero no se asignan', () => {
    pantalla({ pestana: 'jornadas', jornadas: [JORNADA], arbitros: ARBITROS, asignaciones: ASIGNACIONES, edicion: { ...EDICION, cerrada: true } })

    expect(screen.getByText('Ana Árbitra, Beto Referee')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Árbitros de la edición' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Árbitros' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Árbitros del partido/ })).not.toBeInTheDocument()
  })
})

describe('EdicionLigaExplorer · clasificación', () => {
  it('sin partidos finalizados muestra el estado vacío y enlaza la pestaña', () => {
    pantalla({ pestana: 'clasificacion' })

    expect(screen.getByText('Sin clasificación')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Clasificación/ })).toHaveAttribute('href', '/admin/ligas/liga-1/t-1?pestana=clasificacion')
    expect(screen.queryByRole('button', { name: /Añadir/ })).not.toBeInTheDocument()
  })

  it('pinta la tabla con la leyenda de la liga y avisa de los empates sin resolver', () => {
    pantalla({ pestana: 'clasificacion', clasificacion: clasificacionConEmpate() })

    expect(screen.getByRole('heading', { name: 'Clasificación' })).toBeInTheDocument()
    expect(screen.getByText(/Provisional · 2 partidos finalizados/)).toBeInTheDocument()
    expect(screen.getByText('ADULTOS 1')).toBeInTheDocument()
    expect(screen.getByText(/Empate sin resolver en la posición 1: ADULTOS 1, Club X 1\./)).toBeInTheDocument()
    expect(screen.getByText(/Empate sin resolver en la posición 3: Club Y 1, Club Z 1\./)).toBeInTheDocument()
    expect(screen.getByTitle('Ganados 2-0 (3 puntos)')).toBeInTheDocument()
  })

  it('fija el sorteo de un empate en el orden elegido', async () => {
    acciones.fijarSorteoLiga.mockResolvedValue({ ok: true })
    pantalla({ pestana: 'clasificacion', clasificacion: clasificacionConEmpate() })

    fireEvent.click(screen.getAllByRole('button', { name: 'Fijar sorteo' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Subir Club X 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar sorteo' }))

    await waitFor(() => expect(acciones.fijarSorteoLiga).toHaveBeenCalledWith('e-1', ['p-2', 'p-1']))
    await waitFor(() => expect(refrescar).toHaveBeenCalled())
    expect(screen.getByText('Sorteo guardado.')).toBeInTheDocument()
  })

  it('muestra el motivo si el servidor rechaza el sorteo', async () => {
    acciones.fijarSorteoLiga.mockResolvedValue({ ok: false, error: 'Ese empate ya ha cambiado. Recarga la página.' })
    pantalla({ pestana: 'clasificacion', clasificacion: clasificacionConEmpate() })

    fireEvent.click(screen.getAllByRole('button', { name: 'Fijar sorteo' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Guardar sorteo' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Ese empate ya ha cambiado')
    expect(refrescar).not.toHaveBeenCalled()
  })

  it('en una temporada cerrada el empate se avisa pero no se sortea', () => {
    pantalla({ pestana: 'clasificacion', clasificacion: clasificacionConEmpate(), edicion: { ...EDICION, cerrada: true } })

    expect(screen.getByText(/Empate sin resolver en la posición 1/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fijar sorteo' })).not.toBeInTheDocument()
  })
})

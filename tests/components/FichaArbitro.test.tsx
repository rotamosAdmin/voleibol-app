import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import FichaArbitro, { type DatosFichaArbitro } from '@/app/admin/personas/arbitros/[id]/FichaArbitro'
import { asignarArbitroLiga, quitarAsignacionArbitroLiga } from '@/app/admin/ligas/arbitrosActions'

// Feature #875: ficha del árbitro con las competiciones que arbitra y, para
// quien puede asignar, «Asignar» y quitar. Las Server Actions se simulan.

const refrescar = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refrescar }) }))
vi.mock('@/app/admin/personas/actions', () => ({
  actualizarDatosPersona: vi.fn(),
  obtenerDniPersona: vi.fn(),
}))
vi.mock('@/app/admin/personas/cuentaPersonaActions', () => ({
  enviarEnlaceRestablecerContrasenaPersona: vi.fn(),
  generarContrasenaTemporalPersona: vi.fn(),
}))
vi.mock('@/app/admin/ligas/arbitrosActions', () => ({
  asignarArbitroLiga: vi.fn(),
  quitarAsignacionArbitroLiga: vi.fn(),
}))

const BASE: DatosFichaArbitro = {
  arbitro: {
    id: 'u-1',
    personaId: 'p-1',
    nombre: 'Ana Árbitra',
    nombrePila: 'Ana',
    primerApellido: 'Árbitra',
    segundoApellido: null,
    email: 'ana@test.local',
    username: null,
    telefono: '600111222',
    dni: '12345678A',
    email_contacto: null,
    direccion: null,
    activo: true,
    ultimo_login_en: null,
    fecha_baja: null,
    tieneEmailRecuperacion: true,
    tieneSegundoFactor: false,
  },
  asignaciones: [
    { id: 'as-1', nivel: 'edicion', ligaNombre: 'Liga Adultos', temporadaNombre: '2033-34', cerrada: false, jornadaNumero: null, partido: null },
    { id: 'as-2', nivel: 'jornada', ligaNombre: 'Liga Adultos', temporadaNombre: '2033-34', cerrada: false, jornadaNumero: 2, partido: null },
    {
      id: 'as-3',
      nivel: 'partido',
      ligaNombre: 'Liga Adultos',
      temporadaNombre: '2033-34',
      cerrada: false,
      jornadaNumero: 3,
      partido: { local: 'ADULTOS 1', visitante: 'Club X 1', fechaHora: '2033-11-05T09:00:00.000Z' },
    },
    { id: 'as-4', nivel: 'edicion', ligaNombre: 'Liga Vieja', temporadaNombre: '2031-32', cerrada: true, jornadaNumero: null, partido: null },
  ],
  ediciones: [{ id: 'e-1', ligaNombre: 'Liga Adultos', temporadaNombre: '2033-34', jornadas: [] }],
  familiasTutoradas: [],
  invitacionEnviadaEn: null,
}

beforeEach(() => {
  refrescar.mockReset()
  vi.mocked(asignarArbitroLiga).mockReset()
  vi.mocked(quitarAsignacionArbitroLiga).mockReset()
})

describe('FichaArbitro', () => {
  it('si es tutor de una familia, muestra «Relación familiar» enlazada a la familia (bugfix #1073)', () => {
    render(<FichaArbitro datos={{ ...BASE, familiasTutoradas: [{ familiaId: 'f1', nombre: 'Familia Ruiz', hijos: [] }] }} />)

    expect(screen.getByText('Relación familiar')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Familia Ruiz/ })).toHaveAttribute('href', '/admin/personas/familias/f1')
  })

  it('lista lo que arbitra con su nivel: edición completa, jornada y partido', () => {
    render(<FichaArbitro datos={BASE} puedeAsignar />)

    expect(screen.getByText('Competiciones que arbitra')).toBeInTheDocument()
    expect(screen.getByText('Jornada 2')).toBeInTheDocument()
    expect(screen.getByText('ADULTOS 1 - Club X 1')).toBeInTheDocument()
    expect(screen.getAllByText('Edición completa').length).toBeGreaterThan(0)
    expect(screen.getByText('Temporada cerrada')).toBeInTheDocument()
  })

  it('sin asignaciones lo dice con el estado vacío', () => {
    render(<FichaArbitro datos={{ ...BASE, asignaciones: [] }} puedeAsignar />)
    expect(screen.getByText('Sin asignaciones')).toBeInTheDocument()
  })

  it('quita una asignación y refresca; las de una temporada cerrada no se pueden quitar', async () => {
    vi.mocked(quitarAsignacionArbitroLiga).mockResolvedValue({ ok: true })
    render(<FichaArbitro datos={BASE} puedeAsignar />)

    expect(screen.getAllByRole('button', { name: /Quitar la asignación/ })).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Quitar la asignación Jornada 2' }))

    await waitFor(() => expect(quitarAsignacionArbitroLiga).toHaveBeenCalledWith('as-2'))
  })

  it('muestra el error al quitar', async () => {
    vi.mocked(quitarAsignacionArbitroLiga).mockResolvedValue({ ok: false, error: 'No se puede.' })
    render(<FichaArbitro datos={BASE} puedeAsignar />)
    fireEvent.click(screen.getByRole('button', { name: 'Quitar la asignación Jornada 2' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se puede.')
    expect(refrescar).not.toHaveBeenCalled()
  })

  it('«Asignar» abre el modal y asigna la edición completa', async () => {
    vi.mocked(asignarArbitroLiga).mockResolvedValue({ ok: true })
    render(<FichaArbitro datos={BASE} puedeAsignar />)

    fireEvent.click(screen.getByRole('button', { name: /Asignar/ }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Asignar' }))

    await waitFor(() => expect(asignarArbitroLiga).toHaveBeenCalledWith('p-1', 'edicion', ['e-1']))
  })

  it('sin permiso de asignar (secretaría) es solo de consulta', () => {
    render(<FichaArbitro datos={{ ...BASE, ediciones: [] }} />)
    expect(screen.queryByRole('button', { name: /Asignar/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Quitar la asignación/ })).not.toBeInTheDocument()
    expect(screen.getByText('Jornada 2')).toBeInTheDocument()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FichaEntrenador, { type DatosFichaEntrenador } from '@/app/admin/personas/entrenadores/[id]/FichaEntrenador'
import { actualizarDatosPersona, subirFotoPersona } from '@/app/admin/personas/actions'

const routerRefresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/personas/actions', () => ({
  actualizarDatosPersona: vi.fn(),
  subirFotoPersona: vi.fn(),
}))

const DATOS_BASE: DatosFichaEntrenador = {
  entrenador: {
    id: 'e1',
    nombre: 'Roberto García',
    email: 'roberto.login@email.com',
    username: null,
    telefono: '600 123 123',
    dni: '12345678A',
    email_contacto: 'roberto@email.com',
    direccion: 'C/ Las Rozas, 12',
    foto_url: null,
    activo: true,
    ultimo_login_en: '2026-09-10T12:34:00Z',
    incidencias: 1,
  },
  equipos: [
    { id: 'eq1', nombre: 'Infantil B', temporadaId: 't1' },
    { id: 'eq2', nombre: 'Cadete A', temporadaId: 't1' },
  ],
  historial: [
    { id: 'h1', fechaHora: '2026-09-01T18:00:00Z', equipoNombre: 'Infantil B', anteriorNombre: 'Roberto García', nuevoNombre: 'Laura Pérez' },
  ],
  invitacionEnviadaEn: '2026-09-08T09:00:00Z',
}

beforeEach(() => {
  routerRefresh.mockReset()
  vi.mocked(actualizarDatosPersona).mockReset()
  vi.mocked(subirFotoPersona).mockReset()
})

describe('FichaEntrenador', () => {
  it('muestra los datos personales y el estado en el header', () => {
    render(<FichaEntrenador datos={DATOS_BASE} />)

    expect(screen.getAllByText('Roberto García').length).toBeGreaterThan(0)
    expect(screen.getByText('12345678A')).toBeInTheDocument()
    expect(screen.getAllByText('Activo').length).toBeGreaterThan(0)
  })

  it('muestra el email de login y el de contacto por separado, cada uno bajo su etiqueta', () => {
    render(<FichaEntrenador datos={DATOS_BASE} />)

    expect(screen.getByText('Email de login')).toBeInTheDocument()
    expect(screen.getAllByText('roberto.login@email.com').length).toBeGreaterThan(0)
    expect(screen.getByText('Email de contacto (opcional)')).toBeInTheDocument()
    expect(screen.getByText('roberto@email.com')).toBeInTheDocument()
  })

  it('sin email de contacto, la fila muestra "—"', () => {
    render(<FichaEntrenador datos={{ ...DATOS_BASE, entrenador: { ...DATOS_BASE.entrenador, email_contacto: null } }} />)

    const fila = screen.getByText('Email de contacto (opcional)').closest('div')
    expect(fila).toHaveTextContent('—')
  })

  it('lista los equipos actuales con enlace a su ficha', () => {
    render(<FichaEntrenador datos={DATOS_BASE} />)

    const enlace = screen.getByRole('link', { name: /Infantil B/ })
    expect(enlace).toHaveAttribute('href', '/admin/temporadas/t1/equipos/eq1')
    expect(screen.getByText('Cadete A')).toBeInTheDocument()
  })

  it('sin equipos, muestra el EmptyState de equipos asignados', () => {
    render(<FichaEntrenador datos={{ ...DATOS_BASE, equipos: [] }} />)

    expect(screen.getByText('Sin equipos asignados')).toBeInTheDocument()
  })

  it('muestra el historial de reasignaciones', () => {
    render(<FichaEntrenador datos={DATOS_BASE} />)

    expect(screen.getAllByText(/Roberto García/).length).toBeGreaterThan(0)
    expect(screen.getByText(/Laura Pérez/)).toBeInTheDocument()
  })

  it('sin historial, muestra el EmptyState correspondiente', () => {
    render(<FichaEntrenador datos={{ ...DATOS_BASE, historial: [] }} />)

    expect(screen.getByText('Sin historial de reasignaciones')).toBeInTheDocument()
  })

  it('muestra Invitación cuando existe una fecha, "—" cuando no', () => {
    const { rerender } = render(<FichaEntrenador datos={DATOS_BASE} />)
    expect(screen.getByText(/Enviada el/)).toBeInTheDocument()

    rerender(<FichaEntrenador datos={{ ...DATOS_BASE, invitacionEnviadaEn: null }} />)
    expect(screen.queryByText(/Enviada el/)).not.toBeInTheDocument()
  })

  it('abre el modal de edición de datos personales al pulsar Editar, sin abrir el resto de la ficha', async () => {
    const usuario = userEvent.setup()
    render(<FichaEntrenador datos={DATOS_BASE} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    expect(screen.getByText('Editar datos personales')).toBeInTheDocument()
  })
})

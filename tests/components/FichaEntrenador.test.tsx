import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FichaEntrenador, { type DatosFichaEntrenador } from '@/app/admin/personas/entrenadores/[id]/FichaEntrenador'
import { actualizarDatosPersona, obtenerDniPersona } from '@/app/admin/personas/actions'
import { enviarEnlaceRestablecerContrasenaPersona } from '@/app/admin/personas/cuentaPersonaActions'

const routerRefresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/personas/actions', () => ({
  actualizarDatosPersona: vi.fn(),
  obtenerDniPersona: vi.fn(),
}))
vi.mock('@/app/admin/personas/cuentaPersonaActions', () => ({
  enviarEnlaceRestablecerContrasenaPersona: vi.fn(),
  generarContrasenaTemporalPersona: vi.fn(),
}))

const DATOS_BASE: DatosFichaEntrenador = {
  entrenador: {
    id: 'e1',
    personaId: 'p-e1',
    nombre: 'Roberto García',
    nombrePila: 'Roberto',
    primerApellido: 'García',
    segundoApellido: null,
    email: 'roberto.login@email.com',
    username: null,
    telefono: '600 123 123',
    dni: '12345678A',
    email_contacto: 'roberto@email.com',
    direccion: 'C/ Las Rozas, 12',
    activo: true,
    ultimo_login_en: '2026-09-10T12:34:00Z',
    incidencias: 1,
    fecha_baja: null,
    tieneEmailRecuperacion: true,
    tieneSegundoFactor: false,
  },
  equipos: [
    { id: 'eq1', nombre: 'Infantil B', temporadaId: 't1' },
    { id: 'eq2', nombre: 'Cadete A', temporadaId: 't1' },
  ],
  historial: [
    { id: 'h1', fechaHora: '2026-09-01T18:00:00Z', equipoNombre: 'Infantil B', esPartido: false, anteriorNombre: 'Roberto García', nuevoNombre: 'Laura Pérez' },
  ],
  familiasTutoradas: [],
  invitacionEnviadaEn: '2026-09-08T09:00:00Z',
}

beforeEach(() => {
  routerRefresh.mockReset()
  vi.mocked(actualizarDatosPersona).mockReset()
  vi.mocked(obtenerDniPersona).mockResolvedValue({ ok: true, dni: '12345678A' })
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

  it('si es tutor de una familia, muestra «Relación familiar» con la familia y sus hijos; si no, no aparece (bugfix #1073)', () => {
    const { rerender } = render(<FichaEntrenador datos={DATOS_BASE} />)
    expect(screen.queryByText('Relación familiar')).not.toBeInTheDocument()

    rerender(
      <FichaEntrenador
        datos={{ ...DATOS_BASE, familiasTutoradas: [{ familiaId: 'f1', nombre: 'Familia García', hijos: [{ id: 'd1', nombre: 'Ana García' }] }] }}
      />
    )
    expect(screen.getByText('Relación familiar')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Familia García/ })).toHaveAttribute('href', '/admin/personas/familias/f1')
    expect(screen.getByRole('link', { name: /Ana García/ })).toHaveAttribute('href', '/admin/personas/deportistas/d1')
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

  it('el DNI completo solo se pide al editar (feature #581): la ficha muestra el enmascarado que le llega', async () => {
    const usuario = userEvent.setup()
    render(<FichaEntrenador datos={{ ...DATOS_BASE, entrenador: { ...DATOS_BASE.entrenador, dni: '•••••678A' } }} />)

    expect(screen.getAllByText(/•••••678A/).length).toBeGreaterThan(0)
    expect(screen.queryByText('12345678A')).not.toBeInTheDocument()
    expect(obtenerDniPersona).not.toHaveBeenCalled()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))

    expect(obtenerDniPersona).toHaveBeenCalledWith('p-e1')
    expect(await screen.findByDisplayValue('12345678A')).toBeInTheDocument()
  })

  // Feature #144: nombre y apellidos por separado; el usuario no se edita.
  it('edita nombre y apellidos por separado y muestra el usuario sin dejar editarlo', async () => {
    vi.mocked(actualizarDatosPersona).mockResolvedValue({ ok: true })
    const usuario = userEvent.setup()
    render(<FichaEntrenador datos={{ ...DATOS_BASE, entrenador: { ...DATOS_BASE.entrenador, username: 'roberto.gar' } }} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    expect(screen.getByLabelText('Nombre')).toHaveValue('Roberto')
    expect(screen.getByLabelText('Primer apellido')).toHaveValue('García')
    expect(screen.getByLabelText('Nombre de usuario')).toHaveValue('roberto.gar')
    expect(screen.getByLabelText('Nombre de usuario')).toHaveAttribute('readonly')

    await usuario.type(screen.getByLabelText('Segundo apellido'), 'Sanz')
    await screen.findByDisplayValue('12345678A')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(actualizarDatosPersona).toHaveBeenCalledWith(
      'p-e1',
      expect.objectContaining({ nombre: 'Roberto', primerApellido: 'García', segundoApellido: 'Sanz', email: 'roberto.login@email.com' })
    )
    expect(vi.mocked(actualizarDatosPersona).mock.calls[0][1]).not.toHaveProperty('username')
  })

  // Feature #1084: un email de login nuevo no cambia al guardar.
  it('con un email de login nuevo, dice que queda pendiente de aprobar en vez de cerrarse sin más', async () => {
    vi.mocked(actualizarDatosPersona).mockResolvedValue({ ok: true, emailPendiente: 'roberto.nuevo@email.com' })
    const usuario = userEvent.setup()
    render(<FichaEntrenador datos={DATOS_BASE} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await screen.findByDisplayValue('12345678A')
    await usuario.clear(screen.getByLabelText('Email de login'))
    await usuario.type(screen.getByLabelText('Email de login'), 'roberto.nuevo@email.com')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('status')).toHaveTextContent('El email de login todavía no ha cambiado')
    expect(screen.getByRole('status')).toHaveTextContent('roberto.nuevo@email.com')
    await usuario.click(screen.getByRole('button', { name: 'Entendido' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('si no se puede leer el DNI completo, no deja guardar (se borraría el guardado)', async () => {
    vi.mocked(obtenerDniPersona).mockResolvedValue({ ok: false, error: 'No tienes permiso para hacer esto.' })
    const usuario = userEvent.setup()
    render(<FichaEntrenador datos={DATOS_BASE} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))

    expect(await screen.findByText('No tienes permiso para hacer esto.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()
  })

  it('sin enlazarEquipos (secretaria), los equipos no enlazan a Temporadas', () => {
    render(<FichaEntrenador datos={DATOS_BASE} enlazarEquipos={false} />)

    expect(screen.getByText('Infantil B')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Infantil B/ })).not.toBeInTheDocument()
  })

  // Feature #646: llave de restablecer contraseña en la cabecera.
  it('la llave de la cabecera envía el enlace a la persona', async () => {
    const usuario = userEvent.setup()
    vi.mocked(enviarEnlaceRestablecerContrasenaPersona).mockResolvedValue({ ok: true })
    render(<FichaEntrenador datos={DATOS_BASE} />)

    await usuario.click(screen.getByRole('button', { name: 'Restablecer contraseña' }))

    expect(enviarEnlaceRestablecerContrasenaPersona).toHaveBeenCalledWith('p-e1')
  })

  it('sin cuenta activa no hay llave', () => {
    render(<FichaEntrenador datos={{ ...DATOS_BASE, entrenador: { ...DATOS_BASE.entrenador, activo: false } }} />)

    expect(screen.queryByRole('button', { name: /contraseña/ })).not.toBeInTheDocument()
  })
})

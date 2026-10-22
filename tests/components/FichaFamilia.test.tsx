import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { generarContrasenaTemporalPersona } from '@/app/admin/personas/cuentaPersonaActions'
import FichaFamilia, { type DatosFichaFamilia } from '@/app/admin/personas/familias/[id]/FichaFamilia'
import { marcarContactoPrincipal, actualizarObservacionesFamilia, ficharComoDeportista } from '@/app/admin/personas/familias/[id]/actions'

const routerRefresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/personas/cuentaPersonaActions', () => ({
  enviarEnlaceRestablecerContrasenaPersona: vi.fn(),
  generarContrasenaTemporalPersona: vi.fn(),
}))

vi.mock('@/app/admin/personas/familias/[id]/actions', () => ({
  marcarContactoPrincipal: vi.fn(),
  actualizarObservacionesFamilia: vi.fn(),
  ficharComoDeportista: vi.fn(),
}))

const DATOS_BASE: DatosFichaFamilia = {
  familia: { id: 'f1', nombre: 'Familia García López', activo: true, observaciones: null },
  tutores: [
    {
      personaId: 'p1',
      usuarioId: 'u1',
      nombre: 'Marta García',
      telefono: '600 123 123',
      email: 'marta@email.com',
      username: null,
      esContactoPrincipal: true,
      activo: true,
      ultimoLoginEn: null,
      esDeportista: false,
      fechaBaja: null,
      tieneEmailRecuperacion: true,
    },
    {
      personaId: 'p2',
      usuarioId: 'u2',
      nombre: 'Antonio López',
      telefono: '600 456 456',
      email: 'antonio@email.com',
      username: null,
      esContactoPrincipal: false,
      activo: true,
      ultimoLoginEn: null,
      esDeportista: true,
      fechaBaja: null,
      tieneEmailRecuperacion: true,
    },
  ],
  hijos: [{ id: 'h1', nombre: 'Lucía García' }],
  personasVinculables: [],
  equiposDisponibles: [],
}

beforeEach(() => {
  routerRefresh.mockReset()
  vi.mocked(marcarContactoPrincipal).mockReset().mockResolvedValue({ ok: true })
  vi.mocked(actualizarObservacionesFamilia).mockReset().mockResolvedValue({ ok: true })
  vi.mocked(ficharComoDeportista).mockReset().mockResolvedValue({ ok: true })
})

describe('FichaFamilia', () => {
  it('muestra el nombre agregado, el estado y el recuento de tutores/hijos en el header', () => {
    render(<FichaFamilia datos={DATOS_BASE} />)

    expect(screen.getAllByText('Familia García López').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Activa').length).toBeGreaterThan(0)
    expect(screen.getByText('2 tutores · 1 hijo')).toBeInTheDocument()
  })

  it('lista los tutores con su teléfono y email, marcando al contacto principal', () => {
    render(<FichaFamilia datos={DATOS_BASE} />)

    expect(screen.getAllByText('Marta García').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Antonio López').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Principal').length).toBeGreaterThan(0)
    expect(screen.getAllByRole('button', { name: 'Marcar como principal' }).length).toBeGreaterThan(0)
  })

  it('marca a otro tutor como contacto principal al pulsar el botón', async () => {
    const usuario = userEvent.setup()
    render(<FichaFamilia datos={DATOS_BASE} />)

    // DataTable monta a la vez la tabla (oculta por CSS) y las tarjetas
    // móviles de renderMobile — ambas están en el DOM en jsdom, así que hay
    // dos botones con el mismo texto.
    await usuario.click(screen.getAllByRole('button', { name: 'Marcar como principal' })[0])

    expect(marcarContactoPrincipal).toHaveBeenCalledWith('f1', 'p2')
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('lista los hijos con enlace a su ficha de deportista', () => {
    render(<FichaFamilia datos={DATOS_BASE} />)

    const enlace = screen.getByRole('link', { name: /Lucía García/ })
    expect(enlace).toHaveAttribute('href', '/admin/personas/deportistas/h1')
  })

  it('sin hijos, muestra el EmptyState correspondiente', () => {
    render(<FichaFamilia datos={{ ...DATOS_BASE, hijos: [] }} />)

    expect(screen.getByText('Sin hijos vinculados')).toBeInTheDocument()
  })

  it('sin observaciones, muestra el EmptyState con botón para añadir', async () => {
    const usuario = userEvent.setup()
    render(<FichaFamilia datos={DATOS_BASE} />)

    expect(screen.getByText('Sin observaciones')).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Añadir' }))
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
  })

  it('guarda las observaciones editadas', async () => {
    const usuario = userEvent.setup()
    render(<FichaFamilia datos={{ ...DATOS_BASE, familia: { ...DATOS_BASE.familia, observaciones: 'Nota inicial' } }} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    const textarea = screen.getByPlaceholderText('Notas sobre esta familia…')
    await usuario.clear(textarea)
    await usuario.type(textarea, 'Nota actualizada')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(actualizarObservacionesFamilia).toHaveBeenCalledWith('f1', 'Nota actualizada')
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('abre el modal de añadir tutor al pulsar la acción del bloque Tutores', async () => {
    const usuario = userEvent.setup()
    render(<FichaFamilia datos={DATOS_BASE} />)

    await usuario.click(screen.getByRole('button', { name: '+ Añadir tutor' }))
    expect(screen.getByText('Añadir tutor')).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toBeInTheDocument()
  })

  it('un tutor que ya es deportista muestra el badge en vez del botón para ficharlo', () => {
    render(<FichaFamilia datos={DATOS_BASE} />)

    expect(screen.getAllByText('Deportista').length).toBeGreaterThan(0)
    expect(screen.queryAllByRole('button', { name: 'Fichar como deportista' }).length).toBeGreaterThan(0)
  })

  it('ficha a un tutor como deportista de un equipo seleccionado', async () => {
    const usuario = userEvent.setup()
    const datos: DatosFichaFamilia = {
      ...DATOS_BASE,
      equiposDisponibles: [{ id: 'e1', nombre: 'Alevín A', temporadaNombre: '2026/2027' }],
    }
    render(<FichaFamilia datos={datos} />)

    await usuario.click(screen.getAllByRole('button', { name: 'Fichar como deportista' })[0])
    const dialogo = screen.getByRole('dialog', { name: 'Fichar a Marta García como deportista' })

    await usuario.selectOptions(within(dialogo).getByLabelText('Equipo'), 'e1')
    await usuario.click(within(dialogo).getByRole('button', { name: 'Fichar como deportista' }))

    expect(ficharComoDeportista).toHaveBeenCalledWith('p1', 'e1')
    expect(routerRefresh).toHaveBeenCalled()
  })

  // Feature #646: llave por tutor con cuenta activa — con email envía el
  // enlace, sin él genera una contraseña temporal.
  it('cada tutor con cuenta activa tiene su llave; sin email, genera una contraseña temporal', async () => {
    const usuario = userEvent.setup()
    vi.mocked(generarContrasenaTemporalPersona).mockResolvedValue({ ok: true, contrasena: 'abcDEF234xyz' })
    const datos = {
      ...DATOS_BASE,
      tutores: [DATOS_BASE.tutores[0], { ...DATOS_BASE.tutores[1], email: null, username: 'antonio', tieneEmailRecuperacion: false }],
    }
    render(<FichaFamilia datos={datos} />)

    expect(screen.getAllByRole('button', { name: 'Restablecer contraseña' }).length).toBeGreaterThan(0)
    await usuario.click(screen.getAllByRole('button', { name: 'Generar contraseña temporal' })[0])
    await usuario.click(screen.getByRole('button', { name: 'Generar contraseña' }))

    expect(generarContrasenaTemporalPersona).toHaveBeenCalledWith('p2')
    expect(await screen.findByTestId('contrasena-temporal')).toHaveTextContent('abcDEF234xyz')
  })
})

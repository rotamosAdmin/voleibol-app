import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FichaDeportista, { type DatosFichaDeportista } from '@/app/admin/personas/deportistas/[id]/FichaDeportista'
import { actualizarDatosPersona, obtenerDniPersona } from '@/app/admin/personas/actions'
import { asignarEquipoDeportista, cambiarEquipoDeportista } from '@/app/admin/personas/deportistas/[id]/actions'
import { darDeBajaDeportista } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/deportistasActions'

const routerRefresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/personas/deportistas/[id]/actions', () => ({
  asignarEquipoDeportista: vi.fn(),
  cambiarEquipoDeportista: vi.fn(),
}))

vi.mock('@/app/admin/temporadas/[id]/equipos/[equipoId]/deportistasActions', () => ({
  darDeBajaDeportista: vi.fn(),
  guardarDorsalYPosicionesDeportista: vi.fn(),
}))

vi.mock('@/app/admin/personas/actions', () => ({
  actualizarDatosPersona: vi.fn(),
  obtenerDniPersona: vi.fn(),
}))
vi.mock('@/app/admin/personas/cuentaPersonaActions', () => ({
  enviarEnlaceRestablecerContrasenaPersona: vi.fn(),
  generarContrasenaTemporalPersona: vi.fn(),
}))

function edadEsperada(fechaNacimientoISO: string): number {
  const fecha = new Date(fechaNacimientoISO)
  const hoy = new Date()
  let edad = hoy.getFullYear() - fecha.getFullYear()
  const cumpleEsteAnio = new Date(hoy.getFullYear(), fecha.getMonth(), fecha.getDate())
  if (hoy < cumpleEsteAnio) edad--
  return edad
}

const DATOS_BASE: DatosFichaDeportista = {
  deportista: {
    id: 'd1',
    usuarioId: 'u1',
    nombre: 'Carla Blanco',
    nombrePila: 'Carla',
    primerApellido: 'Blanco',
    segundoApellido: null,
    email: 'carla.login@email.com',
    username: null,
    telefono: '622334455',
    dni: '12345678A',
    email_contacto: 'carla@email.com',
    direccion: 'C/ Las Rozas, 12',
    fecha_nacimiento: '2012-09-08',
    fecha_nacimiento_solo_anio: false,
    mayor_de_14_sin_fecha: false,
    activo: true,
    ultimo_login_en: null,
    fecha_baja: null,
    tieneEmailRecuperacion: true,
    tieneSegundoFactor: false,
  },
  equipoActual: {
    equipoDeportistaId: 'ej1',
    id: 'eq1',
    nombre: 'Cadete A',
    categoria: 'cadete',
    temporadaId: 't1',
    temporadaNombre: '2025/2026',
    dorsal: 12,
    posiciones: [
      { posicion: 'receptor_atacante', esPrincipal: true },
      { posicion: 'opuesto', esPrincipal: false },
    ],
  },
  equiposTemporadaActiva: [
    { id: 'eq1', nombre: 'Cadete A', categoria: 'cadete' },
    { id: 'eq2', nombre: 'Juvenil B', categoria: 'juvenil' },
  ],
  equiposActivos: [{ id: 'eq1', nombre: 'Cadete A', temporadaId: 't1' }],
  historial: [
    { id: 'ej1', equipoNombre: 'Cadete A', categoria: 'cadete', temporadaNombre: '2025/2026', dorsal: 12 },
    { id: 'ej2', equipoNombre: 'Infantil A', categoria: 'infantil', temporadaNombre: '2024/2025', dorsal: 8 },
  ],
  tutores: [{ nombre: 'Laura Pérez', telefono: '645678901', email: 'laura.perez@email.com' }],
  hermanos: [{ id: 'd2', nombre: 'Sofía Blanco' }],
  familiasTutoradas: [],
  invitacionEnviadaEn: '2026-09-08T09:00:00Z',
}

beforeEach(() => {
  routerRefresh.mockReset()
  vi.mocked(actualizarDatosPersona).mockReset()
  vi.mocked(obtenerDniPersona).mockResolvedValue({ ok: true, dni: '12345678A' })
  vi.mocked(asignarEquipoDeportista).mockReset()
  vi.mocked(cambiarEquipoDeportista).mockReset()
  vi.mocked(darDeBajaDeportista).mockReset()
})

describe('FichaDeportista', () => {
  it('muestra los datos personales, incluida la edad calculada', () => {
    render(<FichaDeportista datos={DATOS_BASE} />)

    expect(screen.getAllByText('Carla Blanco').length).toBeGreaterThan(0)
    expect(screen.getAllByText('12345678A').length).toBeGreaterThan(0)
    const edad = edadEsperada('2012-09-08')
    expect(screen.getAllByText(`08/09/2012 (${edad} años)`).length).toBeGreaterThan(0)
  })

  it('muestra un único campo Email (el de login), sin desdoblar login/contacto', () => {
    render(<FichaDeportista datos={DATOS_BASE} />)

    expect(screen.getByText('Email')).toBeInTheDocument()
    expect(screen.queryByText('Email de login')).not.toBeInTheDocument()
    expect(screen.queryByText('Email de contacto (opcional)')).not.toBeInTheDocument()
    expect(screen.getAllByText('carla.login@email.com').length).toBeGreaterThan(0)
  })

  it('muestra la información deportiva del equipo actual con posición principal primero', () => {
    render(<FichaDeportista datos={DATOS_BASE} />)

    expect(screen.getAllByText('Cadete A').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Receptor/a-atacante · Opuesto/a').length).toBeGreaterThan(0)
    expect(screen.getAllByText('12').length).toBeGreaterThan(0)
  })

  it('sin equipo activo, muestra el EmptyState de información deportiva', () => {
    render(<FichaDeportista datos={{ ...DATOS_BASE, equipoActual: null }} />)

    expect(screen.getByText('Sin equipo asignado')).toBeInTheDocument()
  })

  it('muestra el preview de historial deportivo y cambia a la pestaña Historial con "Ver todo"', async () => {
    const usuario = userEvent.setup()
    render(<FichaDeportista datos={DATOS_BASE} />)

    expect(screen.getByText(/Infantil A/)).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: /Ver todo/ }))

    expect(screen.getByRole('button', { name: /Historial/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('table')).toBeInTheDocument()
  })

  it('sin historial, muestra el EmptyState correspondiente', () => {
    render(<FichaDeportista datos={{ ...DATOS_BASE, historial: [] }} />)

    expect(screen.getByText('Sin historial deportivo')).toBeInTheDocument()
  })

  it('muestra tutores y hermanos, con enlace a la ficha del hermano (por persona, tenga o no cuenta)', () => {
    render(<FichaDeportista datos={DATOS_BASE} />)

    expect(screen.getByText('Laura Pérez')).toBeInTheDocument()
    expect(screen.getByText('645678901')).toBeInTheDocument()
    const enlace = screen.getByRole('link', { name: /Sofía Blanco/ })
    expect(enlace).toHaveAttribute('href', '/admin/personas/deportistas/d2')
  })

  it('con solo el año de nacimiento muestra "2012", sin día ni edad (feature #579)', () => {
    render(
      <FichaDeportista
        datos={{ ...DATOS_BASE, deportista: { ...DATOS_BASE.deportista, fecha_nacimiento: '2012-12-31', fecha_nacimiento_solo_anio: true } }}
      />
    )

    expect(screen.getAllByText('2012').length).toBeGreaterThan(0)
    expect(screen.queryByText(/31\/12\/2012/)).not.toBeInTheDocument()
  })

  it('sin cuenta y con 14 años cumplidos, ofrece "Crear cuenta" y lo marca como "Sin cuenta"', async () => {
    const usuario = userEvent.setup()
    render(
      <FichaDeportista
        datos={{ ...DATOS_BASE, deportista: { ...DATOS_BASE.deportista, usuarioId: null, email: null, fecha_nacimiento: '2010-01-01' } }}
      />
    )

    expect(screen.getAllByText('Sin cuenta').length).toBeGreaterThan(0)
    await usuario.click(screen.getByRole('button', { name: 'Crear cuenta' }))
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
  })

  it('sin cuenta y menor de 14, no ofrece "Crear cuenta" y explica por qué', () => {
    render(
      <FichaDeportista
        datos={{ ...DATOS_BASE, deportista: { ...DATOS_BASE.deportista, usuarioId: null, email: null, fecha_nacimiento: '2015-12-31', fecha_nacimiento_solo_anio: true } }}
      />
    )

    expect(screen.queryByRole('button', { name: 'Crear cuenta' })).not.toBeInTheDocument()
    expect(screen.getByText(/Menor de 14 años/)).toBeInTheDocument()
  })

  it('sin cuenta, el modal de edición oculta el login y guarda por persona con la fecha de nacimiento', async () => {
    vi.mocked(actualizarDatosPersona).mockResolvedValue({ ok: true })
    const usuario = userEvent.setup()
    render(
      <FichaDeportista
        datos={{ ...DATOS_BASE, deportista: { ...DATOS_BASE.deportista, usuarioId: null, email: null, fecha_nacimiento: '2015-12-31', fecha_nacimiento_solo_anio: true } }}
      />
    )

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    expect(screen.queryByLabelText('Email de login')).not.toBeInTheDocument()
    const fecha = screen.getByLabelText('Fecha de nacimiento')
    expect(fecha).toHaveValue('2015')

    await usuario.clear(fecha)
    await usuario.type(fecha, '03/06/2015')
    // Guardar se habilita cuando llega el DNI completo (feature #581).
    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled())
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(actualizarDatosPersona).toHaveBeenCalledWith(
      'd1',
      expect.objectContaining({ fechaNacimiento: '03/06/2015', dni: '12345678A' })
    )
    expect(vi.mocked(actualizarDatosPersona).mock.calls[0][1]).not.toHaveProperty('email')
  })

  it('sin fecha pero con 14 años cumplidos, lo indica y ofrece "Crear cuenta" (feature #622)', () => {
    render(
      <FichaDeportista
        datos={{
          ...DATOS_BASE,
          deportista: { ...DATOS_BASE.deportista, usuarioId: null, email: null, fecha_nacimiento: null, mayor_de_14_sin_fecha: true },
        }}
      />
    )

    expect(screen.getByText('Sin fecha (ha cumplido 14 años)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Crear cuenta' })).toBeInTheDocument()
  })

  it('sin fecha ni 14 años declarados, no ofrece "Crear cuenta" (feature #622)', () => {
    render(
      <FichaDeportista
        datos={{ ...DATOS_BASE, deportista: { ...DATOS_BASE.deportista, usuarioId: null, email: null, fecha_nacimiento: null } }}
      />
    )

    expect(screen.queryByRole('button', { name: 'Crear cuenta' })).not.toBeInTheDocument()
    expect(screen.getByText(/marca que ha cumplido 14 años/)).toBeInTheDocument()
  })

  it('al borrar la fecha en la edición aparece "Ha cumplido 14 años" y se guarda (feature #622)', async () => {
    vi.mocked(actualizarDatosPersona).mockResolvedValue({ ok: true })
    const usuario = userEvent.setup()
    render(
      <FichaDeportista
        datos={{ ...DATOS_BASE, deportista: { ...DATOS_BASE.deportista, usuarioId: null, email: null, fecha_nacimiento: '2015-12-31', fecha_nacimiento_solo_anio: true } }}
      />
    )

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    expect(screen.queryByRole('checkbox', { name: 'Ha cumplido 14 años' })).not.toBeInTheDocument()
    await usuario.clear(screen.getByLabelText('Fecha de nacimiento'))
    await usuario.click(screen.getByRole('checkbox', { name: 'Ha cumplido 14 años' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled())
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(actualizarDatosPersona).toHaveBeenCalledWith(
      'd1',
      expect.objectContaining({ fechaNacimiento: '', mayorDe14SinFecha: true })
    )
  })

  it('si es tutor de una familia, la enlaza con sus hijos en vez del EmptyState (bugfix #1073)', () => {
    render(
      <FichaDeportista
        datos={{
          ...DATOS_BASE,
          tutores: [],
          hermanos: [],
          familiasTutoradas: [{ familiaId: 'f1', nombre: 'Familia Blanco', hijos: [{ id: 'd3', nombre: 'Mario Blanco' }] }],
        }}
      />
    )

    expect(screen.queryByText('Sin familia vinculada')).not.toBeInTheDocument()
    expect(screen.getByText('Tutor de')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Familia Blanco/ })).toHaveAttribute('href', '/admin/personas/familias/f1')
    expect(screen.getByRole('link', { name: /Mario Blanco/ })).toHaveAttribute('href', '/admin/personas/deportistas/d3')
  })

  it('sin tutores ni hermanos, muestra el EmptyState de familia', () => {
    render(<FichaDeportista datos={{ ...DATOS_BASE, tutores: [], hermanos: [] }} />)

    expect(screen.getByText('Sin familia vinculada')).toBeInTheDocument()
  })

  it('abre el modal de edición de datos personales al pulsar Editar', async () => {
    const usuario = userEvent.setup()
    render(<FichaDeportista datos={DATOS_BASE} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    expect(screen.getByText('Editar datos personales')).toBeInTheDocument()
  })
})

describe('FichaDeportista · gestión del equipo (feature #638)', () => {
  it('sin permiso deportivo no muestra ninguna acción sobre el equipo', () => {
    render(<FichaDeportista datos={DATOS_BASE} />)

    expect(screen.queryByRole('button', { name: 'Cambiar equipo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Quitar equipo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar dorsal y posiciones' })).not.toBeInTheDocument()
  })

  it('sin equipo, "Asignar equipo" abre el modal y asigna con dorsal y posiciones', async () => {
    const usuario = userEvent.setup()
    vi.mocked(asignarEquipoDeportista).mockResolvedValue({ ok: true })
    render(<FichaDeportista datos={{ ...DATOS_BASE, equipoActual: null, equiposActivos: [] }} gestionarEquipo />)

    await usuario.click(screen.getAllByRole('button', { name: 'Asignar equipo' })[0])
    await usuario.selectOptions(screen.getByLabelText('Equipo'), 'eq2')
    await usuario.type(screen.getByLabelText('Dorsal de camiseta'), '9')
    await usuario.click(screen.getByLabelText('Central'))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() =>
      expect(asignarEquipoDeportista).toHaveBeenCalledWith('d1', 'eq2', 9, [{ posicion: 'central', esPrincipal: true }])
    )
  })

  it('sin equipos en la temporada activa no ofrece asignar', () => {
    render(<FichaDeportista datos={{ ...DATOS_BASE, equipoActual: null, equiposTemporadaActiva: [] }} gestionarEquipo />)

    expect(screen.getByText('Sin equipo asignado')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Asignar equipo' })).not.toBeInTheDocument()
  })

  it('un deportista de baja en el club no se puede gestionar', () => {
    render(
      <FichaDeportista
        datos={{ ...DATOS_BASE, deportista: { ...DATOS_BASE.deportista, fecha_baja: '2026-09-01' } }}
        gestionarEquipo
      />
    )

    expect(screen.queryByRole('button', { name: 'Quitar equipo' })).not.toBeInTheDocument()
  })

  it('"Cambiar equipo" precarga dorsal y posiciones del alta actual y no ofrece el mismo equipo', async () => {
    const usuario = userEvent.setup()
    vi.mocked(cambiarEquipoDeportista).mockResolvedValue({ ok: true })
    render(<FichaDeportista datos={DATOS_BASE} gestionarEquipo />)

    await usuario.click(screen.getByRole('button', { name: 'Cambiar equipo' }))
    expect(screen.getByLabelText('Dorsal de camiseta')).toHaveValue(12)
    expect(screen.getByRole('option', { name: 'Juvenil B · Juvenil' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Cadete A · Cadete' })).not.toBeInTheDocument()

    await usuario.selectOptions(screen.getByLabelText('Nuevo equipo'), 'eq2')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() =>
      expect(cambiarEquipoDeportista).toHaveBeenCalledWith('ej1', 'eq2', 12, [
        { posicion: 'receptor_atacante', esPrincipal: true },
        { posicion: 'opuesto', esPrincipal: false },
      ])
    )
  })

  it('muestra el error del servidor sin cerrar el modal', async () => {
    const usuario = userEvent.setup()
    vi.mocked(cambiarEquipoDeportista).mockResolvedValue({ ok: false, error: 'Ya tiene equipo en la temporada' })
    render(<FichaDeportista datos={DATOS_BASE} gestionarEquipo />)

    await usuario.click(screen.getByRole('button', { name: 'Cambiar equipo' }))
    await usuario.selectOptions(screen.getByLabelText('Nuevo equipo'), 'eq2')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Ya tiene equipo en la temporada')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('"Quitar equipo" pide confirmación y da de baja el alta actual', async () => {
    const usuario = userEvent.setup()
    vi.mocked(darDeBajaDeportista).mockResolvedValue({ ok: true })
    render(<FichaDeportista datos={DATOS_BASE} gestionarEquipo />)

    await usuario.click(screen.getByRole('button', { name: 'Quitar equipo' }))
    expect(screen.getByText(/se cerrará hoy y quedará en el historial/)).toBeInTheDocument()
    expect(darDeBajaDeportista).not.toHaveBeenCalled()

    const botones = screen.getAllByRole('button', { name: 'Quitar equipo' })
    await usuario.click(botones[botones.length - 1])

    await waitFor(() => expect(darDeBajaDeportista).toHaveBeenCalledWith('ej1'))
  })

  it('"Editar dorsal y posiciones" abre el modal de la ficha del equipo', async () => {
    const usuario = userEvent.setup()
    render(<FichaDeportista datos={DATOS_BASE} gestionarEquipo />)

    await usuario.click(screen.getByRole('button', { name: 'Editar dorsal y posiciones' }))
    expect(screen.getByText('Dorsal y posiciones — Carla Blanco')).toBeInTheDocument()
  })

  // Feature #646: llave de restablecer contraseña en la cabecera.
  it('cuenta activa sin email de destino: la llave ofrece generar una contraseña temporal', () => {
    render(<FichaDeportista datos={{ ...DATOS_BASE, deportista: { ...DATOS_BASE.deportista, tieneEmailRecuperacion: false } }} />)

    expect(screen.getByRole('button', { name: 'Generar contraseña temporal' })).toBeInTheDocument()
  })

  it('sin cuenta no hay llave', () => {
    render(<FichaDeportista datos={{ ...DATOS_BASE, deportista: { ...DATOS_BASE.deportista, usuarioId: null, email: null } }} />)

    expect(screen.queryByRole('button', { name: /contraseña/ })).not.toBeInTheDocument()
  })
})

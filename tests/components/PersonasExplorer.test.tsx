import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PersonasExplorer, { type Entrenador, type Deportista, type Familia } from '@/app/admin/personas/PersonasExplorer'
import { actualizarDatosPersona, alternarActivoPersona, enviarEnlaceRestablecerContrasenaPersona, subirFotoPersona } from '@/app/admin/personas/actions'
// DataTable monta a la vez la tabla de escritorio y las tarjetas de móvil
// (ocultas por CSS, no por JS — docs/DESIGN.md, mismo patrón que
// WeekGridDesktop/WeekGridMobile), así que jsdom (que no aplica `hidden
// md:block`) ve el nombre de cada persona y sus botones de acción
// duplicados. Todas las búsquedas de este archivo se acotan a la tabla de
// escritorio con `within(tabla())` para no toparse con esa duplicación.
function tabla() {
  return within(screen.getByRole('table'))
}

// FilterBar ("Estado") y la columna "Estado" de DataTable comparten
// etiqueta — a diferencia del helper compartido `selectJuntoAEtiqueta`
// (que asume una única coincidencia de texto), aquí hace falta
// desambiguar por etiqueta (el filtro es un <span>, la cabecera de
// columna un <button>).
function selectDeFiltro(etiqueta: string): HTMLSelectElement {
  const candidato = screen.getAllByText(etiqueta).find((el) => el.tagName === 'SPAN')
  const select = candidato?.parentElement?.querySelector('select')
  if (!select) throw new Error(`No se encontró el filtro "${etiqueta}"`)
  return select as HTMLSelectElement
}

const routerRefresh = vi.fn()
const routerPush = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh, push: routerPush }),
}))

vi.mock('@/app/admin/personas/actions', () => ({
  actualizarDatosPersona: vi.fn(),
  alternarActivoPersona: vi.fn(),
  enviarEnlaceRestablecerContrasenaPersona: vi.fn(),
  subirFotoPersona: vi.fn(),
}))

vi.mock('@/app/admin/personas/FormularioEntrenador', () => ({
  default: () => <p>formulario-entrenador</p>,
}))
vi.mock('@/app/admin/personas/FormularioJugador', () => ({
  default: () => <p>formulario-deportista</p>,
}))
vi.mock('@/app/admin/personas/FormularioFamilia', () => ({
  default: () => <p>formulario-familia</p>,
}))

const ENTRENADORES: Entrenador[] = [
  {
    id: 'ent-1',
    nombre: 'Roberto García',
    telefono: '600123123',
    dni: null,
    email_contacto: null,
    direccion: null,
    foto_url: null,
    email: 'roberto@test.local',
    activo: true,
    ultimo_login_en: '2026-09-10T12:34:00+02:00',
    equipos: ['Infantil B', 'Cadete A'],
    temporadas: ['2025/2026'],
    incidencias: 1,
  },
  {
    id: 'ent-2',
    nombre: 'Laura Pérez',
    telefono: null,
    dni: null,
    email_contacto: null,
    direccion: null,
    foto_url: null,
    email: 'laura@test.local',
    activo: false,
    ultimo_login_en: null,
    equipos: ['Infantil A'],
    temporadas: ['2025/2026'],
    incidencias: 0,
  },
]

const DEPORTISTAS: Deportista[] = [
  {
    id: 'dep-1',
    nombre: 'Lucía García',
    telefono: '600999888',
    dni: null,
    email_contacto: null,
    direccion: null,
    foto_url: null,
    email: 'lucia@test.local',
    activo: true,
    ultimo_login_en: null,
    equipos: ['Infantil B'],
    categorias: ['infantil'],
    temporadas: ['2025/2026'],
  },
]

const FAMILIAS: Familia[] = [
  {
    id: 'fam-1',
    nombre: 'Familia García',
    telefono: '600999888',
    dni: null,
    email_contacto: null,
    direccion: null,
    foto_url: null,
    email: 'familia@test.local',
    activo: true,
    ultimo_login_en: null,
    hijos: ['Lucía García'],
    equipos: ['Infantil B'],
    temporadas: ['2025/2026'],
  },
]

function renderExplorer() {
  return render(
    <PersonasExplorer
      entrenadoresIniciales={ENTRENADORES}
      deportistasIniciales={DEPORTISTAS}
      familiasIniciales={FAMILIAS}
      jugadoresDisponibles={[]}
      error={null}
    />
  )
}

beforeEach(() => {
  routerRefresh.mockClear()
  routerPush.mockClear()
  vi.mocked(actualizarDatosPersona).mockReset()
  vi.mocked(alternarActivoPersona).mockReset()
  vi.mocked(enviarEnlaceRestablecerContrasenaPersona).mockReset()
  vi.mocked(subirFotoPersona).mockReset()
})

describe('PersonasExplorer — pestañas', () => {
  it('empieza en la pestaña Entrenadores, con sus filas', () => {
    renderExplorer()
    expect(screen.getByRole('button', { name: /Entrenadores/ })).toHaveAttribute('aria-pressed', 'true')
    expect(tabla().getByText('Roberto García')).toBeInTheDocument()
    expect(tabla().getByText('Laura Pérez')).toBeInTheDocument()
  })

  it('cambia a Deportistas y muestra sus columnas propias (Categoría)', async () => {
    const usuario = userEvent.setup()
    renderExplorer()

    await usuario.click(screen.getByRole('button', { name: /Deportistas/ }))

    expect(tabla().getByText('Lucía García')).toBeInTheDocument()
    expect(tabla().getByText('Infantil')).toBeInTheDocument()
    expect(tabla().queryByText('Roberto García')).not.toBeInTheDocument()
  })

  it('cambia a Familias y muestra los hijos vinculados', async () => {
    const usuario = userEvent.setup()
    renderExplorer()

    await usuario.click(screen.getByRole('button', { name: /Familias/ }))

    expect(tabla().getByText('Familia García')).toBeInTheDocument()
    expect(tabla().getAllByText('Lucía García').length).toBeGreaterThan(0)
  })
})

describe('PersonasExplorer — búsqueda y filtros', () => {
  it('el buscador filtra por nombre dentro de la pestaña activa', async () => {
    const usuario = userEvent.setup()
    renderExplorer()

    await usuario.type(screen.getByPlaceholderText('Buscar entrenador…'), 'Laura')

    expect(tabla().getByText('Laura Pérez')).toBeInTheDocument()
    expect(tabla().queryByText('Roberto García')).not.toBeInTheDocument()
  })

  it('el filtro Estado deja solo los inactivos', async () => {
    const usuario = userEvent.setup()
    renderExplorer()

    await usuario.selectOptions(selectDeFiltro('Estado'), 'inactivo')

    expect(tabla().getByText('Laura Pérez')).toBeInTheDocument()
    expect(tabla().queryByText('Roberto García')).not.toBeInTheDocument()
  })

  it('el filtro Equipo deja solo quien pertenece a ese equipo', async () => {
    const usuario = userEvent.setup()
    renderExplorer()

    await usuario.selectOptions(selectDeFiltro('Equipo'), 'Cadete A')

    expect(tabla().getByText('Roberto García')).toBeInTheDocument()
    expect(tabla().queryByText('Laura Pérez')).not.toBeInTheDocument()
  })
})

describe('PersonasExplorer — alta contextual', () => {
  it('el botón de alta cambia de etiqueta según la pestaña y abre el formulario correspondiente', async () => {
    const usuario = userEvent.setup()
    renderExplorer()

    expect(screen.getByRole('button', { name: /Nuevo entrenador/ })).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: /Nuevo entrenador/ }))
    expect(screen.getByText('formulario-entrenador')).toBeInTheDocument()
  })
})

describe('PersonasExplorer — acciones de fila', () => {
  it('en Entrenadores, el lápiz navega a la ficha en vez de abrir el modal (issue #297)', async () => {
    const usuario = userEvent.setup()
    renderExplorer()

    await usuario.click(tabla().getAllByRole('button', { name: 'Editar' })[0])

    expect(routerPush).toHaveBeenCalledWith('/admin/personas/entrenadores/ent-1')
    expect(screen.queryByText('Editar datos personales')).not.toBeInTheDocument()
    expect(actualizarDatosPersona).not.toHaveBeenCalled()
  })

  it('en Deportistas, el lápiz navega a la ficha en vez de abrir el modal (issue #300)', async () => {
    const usuario = userEvent.setup()
    renderExplorer()
    await usuario.click(screen.getByRole('button', { name: /Deportistas/ }))

    await usuario.click(tabla().getAllByRole('button', { name: 'Editar' })[0])

    expect(routerPush).toHaveBeenCalledWith('/admin/personas/deportistas/dep-1')
    expect(screen.queryByText('Editar datos personales')).not.toBeInTheDocument()
    expect(actualizarDatosPersona).not.toHaveBeenCalled()
  })

  it('en Familias (sin ficha todavía), el lápiz abre el modal, precarga nombre/teléfono y guarda con actualizarDatosPersona', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarDatosPersona).mockResolvedValue({ ok: true })
    renderExplorer()
    await usuario.click(screen.getByRole('button', { name: /Familias/ }))

    await usuario.click(tabla().getAllByRole('button', { name: 'Editar' })[0])
    expect(screen.getByDisplayValue('Familia García')).toBeInTheDocument()
    expect(screen.getByDisplayValue('600999888')).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(actualizarDatosPersona).toHaveBeenCalledWith('fam-1', {
      nombre: 'Familia García',
      email: 'familia@test.local',
      telefono: '600999888',
      dni: '',
      emailContacto: '',
      direccion: '',
    })
    expect(routerRefresh).toHaveBeenCalled()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('editar permite rellenar dni/email de contacto/dirección y guardarlos', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarDatosPersona).mockResolvedValue({ ok: true })
    renderExplorer()
    await usuario.click(screen.getByRole('button', { name: /Familias/ }))

    await usuario.click(tabla().getAllByRole('button', { name: 'Editar' })[0])
    await usuario.type(screen.getByLabelText('DNI'), '12345678A')
    await usuario.type(screen.getByLabelText('Email de contacto'), 'contacto@email.com')
    await usuario.type(screen.getByLabelText('Dirección'), 'C/ Las Rozas, 12')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(actualizarDatosPersona).toHaveBeenCalledWith('fam-1', {
      nombre: 'Familia García',
      email: 'familia@test.local',
      telefono: '600999888',
      dni: '12345678A',
      emailContacto: 'contacto@email.com',
      direccion: 'C/ Las Rozas, 12',
    })
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('editar precarga y permite cambiar el email de login (issue #297)', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarDatosPersona).mockResolvedValue({ ok: true })
    renderExplorer()
    await usuario.click(screen.getByRole('button', { name: /Familias/ }))

    await usuario.click(tabla().getAllByRole('button', { name: 'Editar' })[0])
    expect(screen.getByDisplayValue('familia@test.local')).toBeInTheDocument()

    await usuario.clear(screen.getByLabelText('Email'))
    await usuario.type(screen.getByLabelText('Email'), 'nuevo@test.local')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(actualizarDatosPersona).toHaveBeenCalledWith('fam-1', {
      nombre: 'Familia García',
      email: 'nuevo@test.local',
      telefono: '600999888',
      dni: '',
      emailContacto: '',
      direccion: '',
    })
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('editar con una foto seleccionada llama primero a subirFotoPersona', async () => {
    const usuario = userEvent.setup()
    vi.mocked(subirFotoPersona).mockResolvedValue({ ok: true })
    vi.mocked(actualizarDatosPersona).mockResolvedValue({ ok: true })
    renderExplorer()
    await usuario.click(screen.getByRole('button', { name: /Familias/ }))

    await usuario.click(tabla().getAllByRole('button', { name: 'Editar' })[0])
    const foto = new File(['contenido'], 'foto.jpg', { type: 'image/jpeg' })
    await usuario.upload(screen.getByLabelText('Foto de perfil'), foto)
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(subirFotoPersona).toHaveBeenCalledWith('fam-1', foto)
    expect(actualizarDatosPersona).toHaveBeenCalled()
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('si falla la subida de la foto, no guarda el resto de datos y muestra el error', async () => {
    const usuario = userEvent.setup()
    vi.mocked(subirFotoPersona).mockResolvedValue({ ok: false, error: 'No se ha podido subir la foto: fallo de red' })
    renderExplorer()
    await usuario.click(screen.getByRole('button', { name: /Familias/ }))

    await usuario.click(tabla().getAllByRole('button', { name: 'Editar' })[0])
    const foto = new File(['contenido'], 'foto.jpg', { type: 'image/jpeg' })
    await usuario.upload(screen.getByLabelText('Foto de perfil'), foto)
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByText('No se ha podido subir la foto: fallo de red')).toBeInTheDocument()
    expect(actualizarDatosPersona).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('la papelera desactiva a una persona activa', async () => {
    const usuario = userEvent.setup()
    vi.mocked(alternarActivoPersona).mockResolvedValue({ ok: true })
    renderExplorer()

    await usuario.click(tabla().getByRole('button', { name: 'Desactivar' }))

    expect(alternarActivoPersona).toHaveBeenCalledWith('ent-1', false)
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('sobre una persona inactiva, la acción es Reactivar', async () => {
    const usuario = userEvent.setup()
    vi.mocked(alternarActivoPersona).mockResolvedValue({ ok: true })
    renderExplorer()

    await usuario.click(tabla().getByRole('button', { name: 'Reactivar' }))

    expect(alternarActivoPersona).toHaveBeenCalledWith('ent-2', true)
  })

  it('el icono de llave envía el enlace de restablecimiento', async () => {
    const usuario = userEvent.setup()
    vi.mocked(enviarEnlaceRestablecerContrasenaPersona).mockResolvedValue({ ok: true })
    renderExplorer()

    await usuario.click(tabla().getAllByRole('button', { name: 'Restablecer contraseña' })[0])

    expect(enviarEnlaceRestablecerContrasenaPersona).toHaveBeenCalledWith('roberto@test.local')
  })
})

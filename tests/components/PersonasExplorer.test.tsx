import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PersonasExplorer, { type Arbitro, type Entrenador, type Deportista, type Familia } from '@/app/admin/personas/PersonasExplorer'
import { actualizarDatosPersona, alternarActivoPersona, alternarActivoFamilia } from '@/app/admin/personas/actions'
import { enviarEnlaceRestablecerContrasenaPersona, generarContrasenaTemporalPersona } from '@/app/admin/personas/cuentaPersonaActions'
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
  alternarActivoFamilia: vi.fn(),
}))
vi.mock('@/app/admin/personas/cuentaPersonaActions', () => ({
  enviarEnlaceRestablecerContrasenaPersona: vi.fn(),
  generarContrasenaTemporalPersona: vi.fn(),
}))

vi.mock('@/app/admin/personas/FormularioEntrenador', () => ({
  default: () => <p>formulario-entrenador</p>,
}))
vi.mock('@/app/admin/personas/FormularioDeportista', () => ({
  default: ({ onAltaCompletada }: { onAltaCompletada: (alta: unknown) => void }) => (
    <button
      type="button"
      onClick={() => onAltaCompletada({ nombre: 'Ana Ruiz', username: 'ana.ruiz', email: null, contrasenaTemporal: 'abcDEF234xyz' })}
    >
      formulario-deportista
    </button>
  ),
}))
vi.mock('@/app/admin/personas/FormularioFamilia', () => ({
  default: () => <p>formulario-familia</p>,
}))

const ENTRENADORES: Entrenador[] = [
  {
    id: 'ent-1',
    persona_id: 'per-1',
    nombre: 'Roberto García',
    telefono: '600123123',
    email_contacto: null,
    direccion: null,
    email: 'roberto@test.local',
    username: null,
    activo: true,
    ultimo_login_en: '2026-09-10T12:34:00+02:00',
    fecha_baja: null,
    tiene_email_recuperacion: true,
    equipos: ['Infantil B', 'Cadete A'],
    temporadas: ['2025/2026'],
    incidencias: 1,
  },
  {
    id: 'ent-2',
    persona_id: 'per-2',
    nombre: 'Laura Pérez',
    telefono: null,
    email_contacto: null,
    direccion: null,
    email: 'laura@test.local',
    username: null,
    activo: false,
    ultimo_login_en: null,
    fecha_baja: null,
    equipos: ['Infantil A'],
    temporadas: ['2025/2026'],
    incidencias: 0,
  },
]

const DEPORTISTAS: Deportista[] = [
  {
    id: 'dep-1',
    usuario_id: 'usu-dep-1',
    nombre: 'Lucía García',
    telefono: '600999888',
    email_contacto: null,
    direccion: null,
    email: 'lucia@test.local',
    username: null,
    activo: true,
    ultimo_login_en: null,
    fecha_baja: null,
    equipos: ['Infantil B'],
    categorias: ['infantil'],
    temporadas: ['2025/2026'],
  },
]

const ARBITROS: Arbitro[] = [
  {
    id: 'arb-1',
    persona_id: 'per-arb-1',
    nombre: 'Ana Árbitra',
    telefono: '600555444',
    email_contacto: null,
    direccion: null,
    email: 'ana@test.local',
    username: null,
    activo: true,
    ultimo_login_en: null,
    fecha_baja: null,
    asignaciones: 2,
    competiciones: ['Liga Adultos · 2033-34'],
  },
  {
    id: 'arb-2',
    persona_id: 'per-arb-2',
    nombre: 'Beto Referee',
    telefono: null,
    email_contacto: null,
    direccion: null,
    email: 'beto@test.local',
    username: null,
    activo: true,
    ultimo_login_en: null,
    fecha_baja: null,
    asignaciones: 0,
    competiciones: [],
  },
]

const TUTOR_PRINCIPAL = {
  nombre: 'Marta García',
  telefono: '600999888',
  email: 'marta@test.local',
  username: null,
  esContactoPrincipal: true,
}

const FAMILIAS: Familia[] = [
  {
    id: 'fam-1',
    nombre: 'Familia García',
    activo: true,
    tutores: [TUTOR_PRINCIPAL],
    contactoPrincipal: TUTOR_PRINCIPAL,
    hijos: ['Lucía García'],
    equipos: ['Infantil B'],
    temporadas: ['2025/2026'],
  },
]

function renderExplorer(
  overrides: { entrenadoresIniciales?: Entrenador[]; arbitrosIniciales?: Arbitro[]; familiasIniciales?: Familia[]; deportistasIniciales?: Deportista[]; puedeImportarDeportistas?: boolean } = {}
) {
  return render(
    <PersonasExplorer
      entrenadoresIniciales={overrides.entrenadoresIniciales ?? ENTRENADORES}
      arbitrosIniciales={overrides.arbitrosIniciales ?? ARBITROS}
      deportistasIniciales={overrides.deportistasIniciales ?? DEPORTISTAS}
      familiasIniciales={overrides.familiasIniciales ?? FAMILIAS}
      deportistasDisponibles={[]}
      personasVinculables={[]}
      puedeImportarDeportistas={overrides.puedeImportarDeportistas}
      error={null}
    />
  )
}

beforeEach(() => {
  routerRefresh.mockClear()
  routerPush.mockClear()
  vi.mocked(actualizarDatosPersona).mockReset()
  vi.mocked(alternarActivoPersona).mockReset()
  vi.mocked(alternarActivoFamilia).mockReset()
  vi.mocked(enviarEnlaceRestablecerContrasenaPersona).mockReset()
  vi.mocked(generarContrasenaTemporalPersona).mockReset()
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

  it('con permiso, "Importar CSV" aparece solo en Deportistas y lleva a la importación (feature #637)', async () => {
    const usuario = userEvent.setup()
    renderExplorer({ puedeImportarDeportistas: true })

    expect(screen.queryByRole('button', { name: 'Importar CSV' })).not.toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: /Deportistas/ }))
    await usuario.click(screen.getByRole('button', { name: 'Importar CSV' }))

    expect(routerPush).toHaveBeenCalledWith('/admin/personas/importar')
  })

  it('sin permiso, Deportistas no ofrece "Importar CSV"', async () => {
    const usuario = userEvent.setup()
    renderExplorer()

    await usuario.click(screen.getByRole('button', { name: /Deportistas/ }))

    expect(screen.queryByRole('button', { name: 'Importar CSV' })).not.toBeInTheDocument()
  })

  it('cambia a Árbitros, con sus asignaciones, y su ficha y alta propias (feature #875)', async () => {
    const usuario = userEvent.setup()
    renderExplorer()

    await usuario.click(screen.getByRole('button', { name: /Árbitros/ }))

    expect(tabla().getByText('Ana Árbitra')).toBeInTheDocument()
    expect(tabla().getByText('2 asignaciones')).toBeInTheDocument()
    expect(tabla().getByText('Sin asignaciones')).toBeInTheDocument()
    expect(tabla().queryByText('Roberto García')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Nuevo árbitro/ })).toBeInTheDocument()

    await usuario.click(within(screen.getByRole('table')).getAllByRole('button', { name: 'Editar' })[0])
    expect(routerPush).toHaveBeenCalledWith('/admin/personas/arbitros/arb-1')
  })

  it('filtra los árbitros por competición asignada (feature #875)', async () => {
    const usuario = userEvent.setup()
    renderExplorer()
    await usuario.click(screen.getByRole('button', { name: /Árbitros/ }))

    await usuario.selectOptions(selectDeFiltro('Competición'), 'Liga Adultos · 2033-34')

    expect(tabla().getByText('Ana Árbitra')).toBeInTheDocument()
    expect(tabla().queryByText('Beto Referee')).not.toBeInTheDocument()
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

describe('PersonasExplorer — fin del alta de un deportista', () => {
  it('cierra el formulario y anuncia el alta con el usuario y la contraseña temporal', async () => {
    const usuario = userEvent.setup()
    renderExplorer()

    await usuario.click(screen.getByRole('button', { name: /Deportistas/ }))
    await usuario.click(screen.getByRole('button', { name: /Nuevo deportista/ }))
    await usuario.click(screen.getByRole('button', { name: 'formulario-deportista' }))

    expect(screen.queryByRole('button', { name: 'formulario-deportista' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Alta completada' })).toBeInTheDocument()
    expect(screen.getByText('ana.ruiz')).toBeInTheDocument()
    expect(screen.getByTestId('contrasena-temporal')).toHaveTextContent('abcDEF234xyz')

    await usuario.click(screen.getAllByRole('button', { name: 'Cerrar' }).at(-1)!)
    expect(screen.queryByRole('dialog', { name: 'Alta completada' })).not.toBeInTheDocument()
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

  it('en Deportistas, desactivar actúa sobre la cuenta, no sobre la persona (feature #579)', async () => {
    vi.mocked(alternarActivoPersona).mockResolvedValue({ ok: true })
    const usuario = userEvent.setup()
    renderExplorer()
    await usuario.click(screen.getByRole('button', { name: /Deportistas/ }))

    await usuario.click(tabla().getByRole('button', { name: 'Desactivar' }))

    expect(alternarActivoPersona).toHaveBeenCalledWith('usu-dep-1', false)
  })

  it('un deportista sin cuenta sale como "Sin cuenta" y sin acciones de acceso (feature #579)', async () => {
    const usuario = userEvent.setup()
    renderExplorer({
      deportistasIniciales: [{ ...DEPORTISTAS[0], usuario_id: null, email: null }],
    })
    await usuario.click(screen.getByRole('button', { name: /Deportistas/ }))

    expect(tabla().getByText('Sin cuenta')).toBeInTheDocument()
    expect(tabla().queryByRole('button', { name: 'Desactivar' })).not.toBeInTheDocument()
    expect(tabla().queryByRole('button', { name: 'Restablecer contraseña' })).not.toBeInTheDocument()
    await usuario.click(tabla().getByRole('button', { name: 'Editar' }))
    expect(routerPush).toHaveBeenCalledWith('/admin/personas/deportistas/dep-1')
  })

  it('en Familias, el lápiz navega a la ficha en vez de abrir ningún modal (issue #303)', async () => {
    const usuario = userEvent.setup()
    renderExplorer()
    await usuario.click(screen.getByRole('button', { name: /Familias/ }))

    await usuario.click(tabla().getAllByRole('button', { name: 'Editar' })[0])

    expect(routerPush).toHaveBeenCalledWith('/admin/personas/familias/fam-1')
    expect(screen.queryByText('Editar datos personales')).not.toBeInTheDocument()
    expect(actualizarDatosPersona).not.toHaveBeenCalled()
  })

  it('en Familias, no hay botón de restablecer contraseña en la fila (puede haber varios tutores, issue #303)', async () => {
    const usuario = userEvent.setup()
    renderExplorer()
    await usuario.click(screen.getByRole('button', { name: /Familias/ }))

    expect(tabla().queryByRole('button', { name: 'Restablecer contraseña' })).not.toBeInTheDocument()
  })

  it('en Familias, la papelera pide confirmación y desactiva la unidad familiar completa vía alternarActivoFamilia (issue #303, aviso issue #387)', async () => {
    const usuario = userEvent.setup()
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(alternarActivoFamilia).mockResolvedValue({ ok: true })
    renderExplorer()
    await usuario.click(screen.getByRole('button', { name: /Familias/ }))

    await usuario.click(tabla().getByRole('button', { name: 'Desactivar' }))

    expect(confirmSpy).toHaveBeenCalledWith(expect.stringMatching(/seguro.*desactivar.*familia/i))
    expect(alternarActivoFamilia).toHaveBeenCalledWith('fam-1', false)
    expect(alternarActivoPersona).not.toHaveBeenCalled()
    expect(routerRefresh).toHaveBeenCalled()
    confirmSpy.mockRestore()
  })

  it('en Familias, si se cancela la confirmación no se desactiva nada (issue #387)', async () => {
    const usuario = userEvent.setup()
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderExplorer()
    await usuario.click(screen.getByRole('button', { name: /Familias/ }))

    await usuario.click(tabla().getByRole('button', { name: 'Desactivar' }))

    expect(alternarActivoFamilia).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
    confirmSpy.mockRestore()
  })

  it('en Familias, reactivar no pide confirmación', async () => {
    const usuario = userEvent.setup()
    const confirmSpy = vi.spyOn(window, 'confirm')
    vi.mocked(alternarActivoFamilia).mockResolvedValue({ ok: true })
    renderExplorer({
      familiasIniciales: [{ ...FAMILIAS[0], activo: false }],
    })
    await usuario.click(screen.getByRole('button', { name: /Familias/ }))

    await usuario.click(tabla().getByRole('button', { name: 'Reactivar' }))

    expect(confirmSpy).not.toHaveBeenCalled()
    expect(alternarActivoFamilia).toHaveBeenCalledWith('fam-1', true)
    confirmSpy.mockRestore()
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

    await usuario.click(tabla().getByRole('button', { name: 'Restablecer contraseña' }))

    expect(enviarEnlaceRestablecerContrasenaPersona).toHaveBeenCalledWith('per-1')
    expect(await tabla().findByRole('button', { name: 'Enlace enviado' })).toBeInTheDocument()
  })

  // Feature #646: la llave aparece en toda cuenta activa; sin email de
  // destino genera una contraseña temporal, previa confirmación.
  it('sin email de destino, la llave genera una contraseña temporal tras confirmar y la muestra', async () => {
    const usuario = userEvent.setup()
    vi.mocked(generarContrasenaTemporalPersona).mockResolvedValue({ ok: true, contrasena: 'abcDEF234xyz' })
    renderExplorer({ entrenadoresIniciales: [{ ...ENTRENADORES[0], email: null, username: 'roberto', tiene_email_recuperacion: false }] })

    await usuario.click(tabla().getByRole('button', { name: 'Generar contraseña temporal' }))
    expect(generarContrasenaTemporalPersona).not.toHaveBeenCalled()
    await usuario.click(screen.getByRole('button', { name: 'Generar contraseña' }))

    expect(generarContrasenaTemporalPersona).toHaveBeenCalledWith('per-1')
    expect(await screen.findByTestId('contrasena-temporal')).toHaveTextContent('abcDEF234xyz')
    expect(enviarEnlaceRestablecerContrasenaPersona).not.toHaveBeenCalled()
  })

  it('una cuenta inactiva no tiene llave', () => {
    renderExplorer({ entrenadoresIniciales: [ENTRENADORES[1]] })

    expect(tabla().queryByRole('button', { name: /contraseña/ })).not.toBeInTheDocument()
  })
})

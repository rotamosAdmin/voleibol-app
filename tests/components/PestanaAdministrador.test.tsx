import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import PestanaAdministrador from '@/app/admin/ajustes/administrador/PestanaAdministrador'
import type { DatosAjustesAdministrador, PersonaAdministracion } from '@/app/admin/ajustes/administrador/datos'

// Feature #675 (mockup docs/mockups/adjustments/Administrador_Desktop.png):
// cuenta propia con nombre editable, correo con cambio verificado, métodos
// de acceso reales e informativos, "Cambiar contraseña" solo con contraseña
// local; equipo de administración con su resumen y privilegios.

const routerRefresh = vi.fn()
const routerPush = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh, push: routerPush }),
}))

const guardarEmailProteccionDatos = vi.fn()
vi.mock('@/app/admin/ajustes/administrador/actions', () => ({
  guardarEmailProteccionDatos: (email: string) => guardarEmailProteccionDatos(email),
}))
const guardarDatosCuentaPropia = vi.fn()
const enviarEnlaceCambioContrasena = vi.fn()
vi.mock('@/lib/actions/cuentaPropia', () => ({
  guardarDatosCuentaPropia: (entrada: unknown) => guardarDatosCuentaPropia(entrada),
  enviarEnlaceCambioContrasena: () => enviarEnlaceCambioContrasena(),
}))
// Las acciones de Personas que importan el modal y la llave reutilizados.
vi.mock('@/app/admin/personas/actions', () => ({
  actualizarDatosPersona: vi.fn(),
  obtenerDniPersona: vi.fn().mockResolvedValue({ ok: true, dni: null }),
}))
vi.mock('@/app/admin/personas/cuentaPersonaActions', () => ({
  enviarEnlaceRestablecerContrasenaPersona: vi.fn(),
  generarContrasenaTemporalPersona: vi.fn(),
}))

function persona(datos: Partial<PersonaAdministracion> = {}): PersonaAdministracion {
  return {
    personaId: 'p-propia',
    nombre: 'Ana Ortiz',
    nombrePila: 'Ana',
    primerApellido: 'Ortiz',
    segundoApellido: null,
    roles: ['Administrador'],
    tieneCuenta: true,
    email: 'ana@club.test',
    username: 'ana.ortiz',
    tieneContrasena: true,
    tieneGoogle: false,
    tieneSegundoFactor: false,
    tieneEmailRecuperacion: true,
    privilegios: { puede: ['Entrar en Administración', 'Ajustes del club, pabellones y alertas'], noPuede: ['Vista de entrenador'] },
    telefono: null,
    emailContacto: null,
    direccion: null,
    ...datos,
  }
}

const SECRETARIA = persona({
  personaId: 'p-secretaria',
  nombre: 'Marta Ruiz',
  nombrePila: 'Marta',
  primerApellido: 'Ruiz',
  roles: ['Secretaría'],
  email: 'marta@club.test',
  username: 'marta.ruiz',
  privilegios: { puede: ['Entrar en Administración', 'Personas: altas, datos de contacto y DNI'], noPuede: ['Ajustes del club, pabellones y alertas'] },
})

const USO: DatosAjustesAdministrador['uso'] = {
  baseBytes: 12.5 * 1024 * 1024,
  tablas: [{ tabla: 'operaciones', bytes: 2 * 1024 * 1024, filas: 1500 }],
  buckets: [{ bucket: 'incidencias', bytes: 900 * 1024 * 1024, archivos: 1200 }],
}

function montar(datos: Partial<DatosAjustesAdministrador> = {}) {
  return render(
    <PestanaAdministrador propia={{ ...persona(), emailPendiente: null, segundoFactor: { activo: false, obligatorio: false, codigosRestantes: 0 }, ...datos.propia }} equipo={datos.equipo ?? [SECRETARIA]}
      emailProteccionDatos={'emailProteccionDatos' in datos ? datos.emailProteccionDatos! : 'datos@club.test'}
      uso={datos.uso ?? USO}
    />
  )
}

const resumen = () => screen.getByRole('complementary', { name: 'Resumen' })
const guardar = () => screen.getByRole('button', { name: /Guardar cambios/ })

beforeEach(() => {
  guardarEmailProteccionDatos.mockReset()
  guardarDatosCuentaPropia.mockReset()
  enviarEnlaceCambioContrasena.mockReset()
  routerRefresh.mockReset()
  routerPush.mockReset()
})

describe('PestanaAdministrador', () => {
  it('muestra la cuenta propia: datos editables, métodos reales y su resumen con privilegios', () => {
    montar()

    expect(screen.getByLabelText('Nombre')).toHaveValue('Ana')
    expect(screen.getByLabelText('Primer apellido')).toHaveValue('Ortiz')
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('ana@club.test')
    expect(screen.getByLabelText('Google: no activo')).toBeInTheDocument()
    expect(screen.getByLabelText('Contraseña: activo')).toBeInTheDocument()
    expect(screen.getByText(/Accedes con tu usuario \(usuario ana\.ortiz\) y tu contraseña/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Cambiar contraseña/ })).toBeEnabled()
    expect(guardar()).toBeDisabled()

    expect(within(resumen()).getByText('Resumen del administrador')).toBeInTheDocument()
    expect(within(resumen()).getByText('Contraseña')).toBeInTheDocument()
    expect(within(within(resumen()).getByRole('list', { name: 'Puede' })).getByText('Ajustes del club, pabellones y alertas')).toBeInTheDocument()
    expect(within(within(resumen()).getByRole('list', { name: 'No puede' })).getByText('Vista de entrenador')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/hash|token/i)
  })

  it('con solo Google no hay "Cambiar contraseña" ni formulario de contraseña', () => {
    montar({ propia: { ...persona({ tieneContrasena: false, tieneGoogle: true }), emailPendiente: null, segundoFactor: { activo: false, obligatorio: false, codigosRestantes: 0 } } })

    expect(screen.getByLabelText('Google: activo')).toBeInTheDocument()
    expect(screen.getByLabelText('Contraseña: no activo')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cambiar contraseña/ })).not.toBeInTheDocument()
    expect(document.querySelector('input[type="password"]')).toBeNull()
    expect(screen.getByText(/Accedes con tu cuenta de Google/)).toBeInTheDocument()
  })

  it('con Google y contraseña marca los dos métodos', () => {
    montar({ propia: { ...persona({ tieneGoogle: true }), emailPendiente: null, segundoFactor: { activo: false, obligatorio: false, codigosRestantes: 0 } } })

    expect(screen.getByLabelText('Google: activo')).toBeInTheDocument()
    expect(screen.getByLabelText('Contraseña: activo')).toBeInTheDocument()
    expect(within(resumen()).getByText('Google y contraseña')).toBeInTheDocument()
  })

  it('guarda el nombre y avisa de que el correo nuevo queda pendiente de aprobar desde el actual (feature #1084)', async () => {
    guardarDatosCuentaPropia.mockResolvedValue({ ok: true, emailPendiente: 'nueva@club.test' })
    montar()

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Ana María' } })
    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'nueva@club.test' } })
    expect(screen.getByText('Tienes cambios sin guardar.')).toBeInTheDocument()
    fireEvent.click(guardar())

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/aprobar el cambio a nueva@club\.test/))
    expect(guardarDatosCuentaPropia).toHaveBeenCalledWith({
      nombre: 'Ana María',
      primerApellido: 'Ortiz',
      segundoApellido: '',
      email: 'nueva@club.test',
    })
    // El correo actual se mantiene hasta aprobar y confirmar el nuevo.
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('ana@club.test')
    expect(screen.getByText(/pendiente de aprobar/)).toHaveTextContent('nueva@club.test')
    expect(guardar()).toBeDisabled()
  })

  it('muestra el error del correo bajo el campo', async () => {
    guardarDatosCuentaPropia.mockResolvedValue({
      ok: false,
      error: 'El nombre se ha guardado, pero el correo no.',
      errorEmail: 'Ya existe otra cuenta con ese correo. Elige uno distinto.',
    })
    montar()

    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'otra@club.test' } })
    fireEvent.click(guardar())

    expect(await screen.findByText('Ya existe otra cuenta con ese correo. Elige uno distinto.')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('El nombre se ha guardado, pero el correo no.')
  })

  it('"Descartar cambios" vuelve a lo guardado', () => {
    montar()

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Otra' } })
    fireEvent.click(screen.getByRole('button', { name: /Descartar cambios/ }))

    expect(screen.getByLabelText('Nombre')).toHaveValue('Ana')
    expect(guardar()).toBeDisabled()
  })

  it('"Cambiar contraseña" envía el enlace', async () => {
    enviarEnlaceCambioContrasena.mockResolvedValue({ ok: true })
    montar()

    fireEvent.click(screen.getByRole('button', { name: /Cambiar contraseña/ }))

    expect(await screen.findByText(/Te hemos enviado un enlace a tu correo/)).toBeInTheDocument()
    expect(enviarEnlaceCambioContrasena).toHaveBeenCalledTimes(1)
  })

  it('pulsar una persona del equipo muestra su resumen y sus privilegios; "Ver el mío" vuelve', () => {
    montar()

    const fila = screen.getByRole('button', { name: /^Marta Ruiz/ })
    fireEvent.click(fila)

    expect(fila).toHaveAttribute('aria-pressed', 'true')
    expect(within(resumen()).getByText('Resumen del usuario')).toBeInTheDocument()
    expect(within(resumen()).getAllByText('Marta Ruiz').length).toBeGreaterThan(0)
    expect(within(within(resumen()).getByRole('list', { name: 'Puede' })).getByText('Personas: altas, datos de contacto y DNI')).toBeInTheDocument()
    expect(within(within(resumen()).getByRole('list', { name: 'No puede' })).getByText('Ajustes del club, pabellones y alertas')).toBeInTheDocument()

    fireEvent.click(within(resumen()).getByRole('button', { name: 'Ver el mío' }))
    expect(within(resumen()).getByText('Resumen del administrador')).toBeInTheDocument()
  })

  it('cada persona del equipo tiene lápiz (datos personales) y llave (restablecer contraseña)', async () => {
    montar()

    expect(screen.getByRole('button', { name: 'Restablecer contraseña' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Editar datos de Marta Ruiz' }))

    const dialogo = await screen.findByRole('dialog')
    expect(within(dialogo).getByLabelText('Nombre')).toHaveValue('Marta')
  })

  it('una persona sin cuenta no tiene llave y su resumen lo explica', () => {
    montar({
      equipo: [
        persona({
          personaId: 'p-tesorero',
          nombre: 'Luis Gil',
          nombrePila: 'Luis',
          primerApellido: 'Gil',
          roles: ['Tesorería'],
          tieneCuenta: false,
          email: null,
          username: null,
          tieneContrasena: false,
          privilegios: { puede: [], noPuede: ['Entrar en Administración'] },
        }),
      ],
    })

    expect(screen.queryByRole('button', { name: /Restablecer contraseña|Generar contraseña/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Luis Gil/ }))
    expect(within(resumen()).getByText('Sin cuenta: no accede a la aplicación.')).toBeInTheDocument()
  })

  it('sin nadie más en administración, EmptyState con acceso a Personas', () => {
    montar({ equipo: [] })

    expect(screen.getByText('Nadie más en administración')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ir a Personas' }))
    expect(routerPush).toHaveBeenCalledWith('/admin/personas')
  })

  describe('email de protección de datos (feature #879)', () => {
    it('muestra el email actual, o «Sin configurar»', () => {
      const { unmount } = montar()
      expect(screen.getByText('datos@club.test')).toBeTruthy()
      unmount()
      montar({ emailProteccionDatos: null })
      expect(screen.getByText('Sin configurar')).toBeTruthy()
    })

    it('«Editar» abre el modal con el aviso de versión nueva y guarda el email nuevo', async () => {
      guardarEmailProteccionDatos.mockResolvedValue({ ok: true, email: 'nuevo@club.test' })
      montar()
      fireEvent.click(screen.getByRole('button', { name: 'Editar email de protección de datos' }))
      expect(screen.getByText(/versión nueva de la política de privacidad/)).toBeTruthy()
      fireEvent.change(screen.getByLabelText('Email *'), { target: { value: 'nuevo@club.test' } })
      fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
      await waitFor(() => expect(guardarEmailProteccionDatos).toHaveBeenCalledWith('nuevo@club.test'))
      await waitFor(() => expect(screen.queryByLabelText('Email *')).toBeNull())
    })

    it('muestra el error del servidor junto al campo y no cierra el modal', async () => {
      guardarEmailProteccionDatos.mockResolvedValue({ ok: false, error: 'Revisa el email.', errorEmail: 'Email no válido.' })
      montar()
      fireEvent.click(screen.getByRole('button', { name: 'Editar email de protección de datos' }))
      fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
      expect(await screen.findByText('Email no válido.')).toBeTruthy()
      expect(routerRefresh).not.toHaveBeenCalled()
    })
  })

  describe('uso del almacenamiento (techdebt #914)', () => {
    it('muestra la base y los archivos frente al límite, y lo que más ocupa', () => {
      montar()
      expect(screen.getByText('12,5 MB de 500 MB · 3 %')).toBeTruthy()
      expect(screen.getByText('900 MB de 1 GB · 88 % · Cerca del límite')).toBeTruthy()
      expect(screen.getByText('operaciones')).toBeTruthy()
      expect(screen.getByText('2 MB · 1500 filas')).toBeTruthy()
      expect(screen.getByText('Archivos · incidencias')).toBeTruthy()
    })

    it('sin Storage, los archivos salen como «No disponible»', () => {
      montar({ uso: { ...USO, buckets: null } })
      expect(screen.getByText('No disponible')).toBeTruthy()
    })
  })
})

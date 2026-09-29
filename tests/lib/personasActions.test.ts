import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import nodemailer from 'nodemailer'
import {
  actualizarDatosPersona,
  alternarActivoPersona,
  enviarEnlaceRestablecerContrasenaPersona,
  subirFotoPersona,
} from '@/app/admin/personas/actions'
import { accionComo } from '../setup/peticionComo'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// afterEach (no afterAll): varios tests de este fichero reutilizan el mismo
// nombre literal ("Nombre sin cambios") — con limpieza diferida al final del
// fichero coexistirían varias personas de prueba con ese nombre a la vez,
// disparando la validación real de "ya existe otra persona con ese nombre"
// (actualizarDatosPersona). Limpiar tras cada `it`, como antes, evita la
// colisión y sigue protegiendo contra un `expect()` que falle a mitad de test.
const limpieza = registroDeLimpieza()
afterEach(() => limpieza.limpiar())

// enviarEnlaceRestablecerContrasenaPersona() reutiliza desde la sub-issue 120.3
// (issue #179) el mismo helper que solicitarRecuperacion() (lib/auth/recuperacion.ts,
// envío de email vía nodemailer) — mismo mock que tests/lib/authActions.test.ts.
vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn() },
}))
vi.mock('@/lib/origenPeticion', () => ({
  origenActual: async () => 'https://club.test',
}))

const sendMail = vi.fn().mockResolvedValue(undefined)
vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail } as any)

// subirFotoPersona() (issue #280) usa crearClienteSupabaseAdmin(), igual que
// crearIncidencia() (issue #181) — Storage local no tiene el bucket "personas"
// configurado (a diferencia de Producción, ver docs/TODO.md), así que se
// mockea aquí en vez de subir de verdad.
const storageUpload = vi.fn()
const storageGetPublicUrl = vi.fn()
vi.mock('@/lib/supabaseAdmin', () => ({
  crearClienteSupabaseAdmin: () => ({
    storage: { from: () => ({ upload: storageUpload, getPublicUrl: storageGetPublicUrl }) },
  }),
}))

beforeEach(() => {
  sendMail.mockClear()
  storageUpload.mockReset().mockResolvedValue({ error: null })
  storageGetPublicUrl.mockReset().mockReturnValue({ data: { publicUrl: 'https://storage.test/personas/foto.jpg' } })
})

const SIN_DATOS_AMPLIADOS = { dni: '', emailContacto: '', direccion: '' }

// Regresión de la techdebt #151 (heredada por la issue #276, que consolida
// las 3 pantallas de entrenadores/deportistas/familias en Personas):
// `actualizarDatosPersona`/`alternarActivoPersona` solo están protegidas por
// la policy RLS "Solo el admin gestiona usuarios". Al leer/escribir vía
// lib/db/ (conexión como "postgres", que Postgres exime de RLS por ser el
// dueño de la tabla — ver docs/DATABASE.md), esa protección desaparece y
// hace falta el chequeo de rol explícito en el propio código — este test
// cubre justo eso.

function emailDePrueba() {
  return `persona-prueba-${randomUUID()}@test.local`
}

async function crearPersonaDePrueba() {
  const email = emailDePrueba()
  const id = limpieza.usuario(await crearPerfilDePrueba(email))
  return { id, email }
}

describe('actualizarDatosPersona', () => {
  it('un admin puede cambiar el nombre y el teléfono de otra persona', async () => {
    const { id, email } = await crearPersonaDePrueba()
    const nuevoNombre = `Nombre nuevo ${randomUUID()}`

    const resultado = await accionComo('admin', () =>
      actualizarDatosPersona(id, { nombre: nuevoNombre, email, telefono: '600123123', ...SIN_DATOS_AMPLIADOS })
    )

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin.from('usuarios').select('personas(nombre, telefono)').eq('id', id).single()
    expect((perfil as any)?.personas?.nombre).toBe(nuevoNombre)
    expect((perfil as any)?.personas?.telefono).toBe('600123123')
  })

  it('un admin puede cambiar el dni, el email de contacto y la dirección de otra persona', async () => {
    const { id, email } = await crearPersonaDePrueba()

    const resultado = await accionComo('admin', () =>
      actualizarDatosPersona(id, {
        nombre: 'Nombre sin cambios',
        email,
        telefono: '',
        dni: '12345678A',
        emailContacto: 'contacto@email.com',
        direccion: 'C/ Las Rozas, 12, Collado Villalba (Madrid)',
      })
    )

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin
      .from('usuarios')
      .select('personas(dni, email, direccion)')
      .eq('id', id)
      .single()
    expect((perfil as any)?.personas?.dni).toBe('12345678A')
    expect((perfil as any)?.personas?.email).toBe('contacto@email.com')
    expect((perfil as any)?.personas?.direccion).toBe('C/ Las Rozas, 12, Collado Villalba (Madrid)')
  })

  it('un admin puede cambiar el email de login de otra persona (issue #297)', async () => {
    const { id } = await crearPersonaDePrueba()
    const nuevoEmail = emailDePrueba()

    const resultado = await accionComo('admin', () =>
      actualizarDatosPersona(id, { nombre: 'Nombre sin cambios', email: nuevoEmail, telefono: '', ...SIN_DATOS_AMPLIADOS })
    )

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin.from('usuarios').select('email').eq('id', id).single()
    expect(perfil?.email).toBe(nuevoEmail)
  })

  // Issue #502: email/username ya pueden quedar vacíos por separado (una
  // cuenta puede darse de alta solo con uno de los dos) — lo que ya no se
  // permite es quedarse sin los dos a la vez, forzado por el CHECK
  // `usuarios_email_o_username_chk` de la base de datos.
  it('no permite dejar vacíos a la vez el email y el nombre de usuario de login', async () => {
    const { id, email } = await crearPersonaDePrueba()

    const resultado = await accionComo('admin', () =>
      actualizarDatosPersona(id, { nombre: 'Nombre sin cambios', email: '  ', username: '', telefono: '', ...SIN_DATOS_AMPLIADOS })
    )

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/email.*usuario/i)
    const { data: perfil } = await admin.from('usuarios').select('email').eq('id', id).single()
    expect(perfil?.email).toBe(email)
  })

  it('no permite cambiar el email de login a uno ya usado por otro usuario', async () => {
    const otra = await crearPersonaDePrueba()
    const { id, email } = await crearPersonaDePrueba()

    const resultado = await accionComo('admin', () =>
      actualizarDatosPersona(id, { nombre: 'Nombre sin cambios', email: otra.email, telefono: '', ...SIN_DATOS_AMPLIADOS })
    )

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/ya existe/i)
    const { data: perfil } = await admin.from('usuarios').select('email').eq('id', id).single()
    expect(perfil?.email).toBe(email)
  })

  it('un entrenador (no admin) NO puede cambiar el nombre de otra persona', async () => {
    const { id, email } = await crearPersonaDePrueba()
    const { data: antes } = await admin.from('usuarios').select('personas(nombre)').eq('id', id).single()

    const resultado = await accionComo('entrenadorPrincipal', () =>
      actualizarDatosPersona(id, { nombre: 'Nombre no autorizado', email, telefono: '', ...SIN_DATOS_AMPLIADOS })
    )

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
    const { data: despues } = await admin.from('usuarios').select('personas(nombre)').eq('id', id).single()
    expect((despues as any)?.personas?.nombre).toBe((antes as any)?.personas?.nombre)
  })
})

describe('subirFotoPersona', () => {
  it('un admin puede subir la foto de perfil de otra persona', async () => {
    const { id } = await crearPersonaDePrueba()
    const foto = new File(['contenido'], 'foto.jpg', { type: 'image/jpeg' })

    const resultado = await accionComo('admin', () => subirFotoPersona(id, foto))

    expect(resultado).toEqual({ ok: true })
    expect(storageUpload).toHaveBeenCalledTimes(1)
    const { data: perfil } = await admin.from('usuarios').select('personas(foto_url)').eq('id', id).single()
    expect((perfil as any)?.personas?.foto_url).toBe('https://storage.test/personas/foto.jpg')
  })

  it('si Storage falla al subir, no guarda foto_url y devuelve el error', async () => {
    storageUpload.mockResolvedValue({ error: { message: 'fallo de red' } })
    const { id } = await crearPersonaDePrueba()
    const foto = new File(['contenido'], 'foto.jpg', { type: 'image/jpeg' })

    const resultado = await accionComo('admin', () => subirFotoPersona(id, foto))

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/fallo de red/)
    const { data: perfil } = await admin.from('usuarios').select('personas(foto_url)').eq('id', id).single()
    expect((perfil as any)?.personas?.foto_url).toBeNull()
  })

  it('un entrenador (no admin) NO puede subir la foto de perfil de otra persona', async () => {
    const { id } = await crearPersonaDePrueba()
    const foto = new File(['contenido'], 'foto.jpg', { type: 'image/jpeg' })

    const resultado = await accionComo('entrenadorPrincipal', () => subirFotoPersona(id, foto))

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
  })
})

describe('alternarActivoPersona', () => {
  it('un admin puede desactivar a otra persona', async () => {
    const { id } = await crearPersonaDePrueba()

    const resultado = await accionComo('admin', () => alternarActivoPersona(id, false))

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin.from('usuarios').select('activo').eq('id', id).single()
    expect(perfil?.activo).toBe(false)
  })

  it('un entrenador (no admin) NO puede desactivar a otra persona', async () => {
    const { id } = await crearPersonaDePrueba()

    const resultado = await accionComo('entrenadorPrincipal', () => alternarActivoPersona(id, false))

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
    const { data: perfil } = await admin.from('usuarios').select('activo').eq('id', id).single()
    expect(perfil?.activo).toBe(true)
  })
})

describe('enviarEnlaceRestablecerContrasenaPersona', () => {
  it('envía un email con un enlace de recuperación a la persona', async () => {
    const email = `persona-prueba-${randomUUID()}@test.local`
    limpieza.usuario(await crearPerfilDePrueba(email))

    const resultado = await enviarEnlaceRestablecerContrasenaPersona(email)

    expect(resultado).toEqual({ ok: true })
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)
  })
})

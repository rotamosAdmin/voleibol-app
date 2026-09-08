import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import nodemailer from 'nodemailer'
import {
  actualizarNombreEntrenador,
  alternarActivoEntrenador,
  enviarEnlaceRestablecerContrasena,
} from '@/app/admin/entrenadores/actions'
import { accionComo } from '../setup/peticionComo'
import { admin, borrarUsuarioDePrueba } from '../setup/seedUsuarios'

// enviarEnlaceRestablecerContrasena() reutiliza desde la sub-issue 120.3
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

beforeEach(() => {
  sendMail.mockClear()
})

// Regresión de la techdebt #151: `actualizarNombreEntrenador`/`alternarActivoEntrenador`
// solo estaban protegidas por la policy RLS "Solo el admin gestiona perfiles". Al migrar
// su acceso a `perfiles` a lib/db/ (conexión como "postgres", que Postgres exime de RLS
// por ser el dueño de la tabla — ver docs/DATABASE.md), esa protección desapareció y hubo
// que añadir el chequeo de rol explícito en el propio código — este test cubre justo eso.

const PASSWORD = 'Test1234!'

async function crearEntrenadorDePrueba() {
  const email = `entrenador-prueba-${randomUUID()}@test.local`
  const { data: usuario, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  })
  if (error || !usuario.user) throw new Error(`No se pudo crear el entrenador de prueba: ${error?.message}`)
  return usuario.user.id
}

describe('actualizarNombreEntrenador', () => {
  it('un admin puede cambiar el nombre de otro entrenador', async () => {
    const id = await crearEntrenadorDePrueba()
    const nuevoNombre = `Nombre nuevo ${randomUUID()}`

    const resultado = await accionComo('admin', () => actualizarNombreEntrenador(id, nuevoNombre))

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin.from('perfiles').select('nombre').eq('id', id).single()
    expect(perfil?.nombre).toBe(nuevoNombre)

    await borrarUsuarioDePrueba(id)
  })

  it('un entrenador (no admin) NO puede cambiar el nombre de otro entrenador', async () => {
    const id = await crearEntrenadorDePrueba()
    const { data: antes } = await admin.from('perfiles').select('nombre').eq('id', id).single()

    const resultado = await accionComo('entrenadorPrincipal', () =>
      actualizarNombreEntrenador(id, 'Nombre no autorizado')
    )

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
    const { data: despues } = await admin.from('perfiles').select('nombre').eq('id', id).single()
    expect(despues?.nombre).toBe(antes?.nombre)

    await borrarUsuarioDePrueba(id)
  })
})

describe('alternarActivoEntrenador', () => {
  it('un admin puede desactivar a otro entrenador', async () => {
    const id = await crearEntrenadorDePrueba()

    const resultado = await accionComo('admin', () => alternarActivoEntrenador(id, false))

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin.from('perfiles').select('activo').eq('id', id).single()
    expect(perfil?.activo).toBe(false)

    await borrarUsuarioDePrueba(id)
  })

  it('un entrenador (no admin) NO puede desactivar a otro entrenador', async () => {
    const id = await crearEntrenadorDePrueba()

    const resultado = await accionComo('entrenadorPrincipal', () => alternarActivoEntrenador(id, false))

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
    const { data: perfil } = await admin.from('perfiles').select('activo').eq('id', id).single()
    expect(perfil?.activo).toBe(true)

    await borrarUsuarioDePrueba(id)
  })
})

describe('enviarEnlaceRestablecerContrasena', () => {
  it('envía un email con un enlace de recuperación al entrenador', async () => {
    const email = `entrenador-prueba-${randomUUID()}@test.local`
    const { data: usuario, error } = await admin.auth.admin.createUser({
      email,
      password: 'Test1234!',
      email_confirm: true,
    })
    if (error || !usuario.user) throw new Error(`No se pudo crear el entrenador de prueba: ${error?.message}`)

    const resultado = await enviarEnlaceRestablecerContrasena(email)

    expect(resultado).toEqual({ ok: true })
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)

    await borrarUsuarioDePrueba(usuario.user.id)
  })
})

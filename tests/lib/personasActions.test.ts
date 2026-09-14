import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import nodemailer from 'nodemailer'
import {
  actualizarDatosPersona,
  alternarActivoPersona,
  enviarEnlaceRestablecerContrasenaPersona,
} from '@/app/admin/personas/actions'
import { accionComo } from '../setup/peticionComo'
import { admin, borrarUsuarioDePrueba, crearPerfilDePrueba } from '../setup/seedUsuarios'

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

beforeEach(() => {
  sendMail.mockClear()
})

// Regresión de la techdebt #151 (heredada por la issue #276, que consolida
// las 3 pantallas de entrenadores/jugadores/familias en Personas):
// `actualizarDatosPersona`/`alternarActivoPersona` solo están protegidas por
// la policy RLS "Solo el admin gestiona usuarios". Al leer/escribir vía
// lib/db/ (conexión como "postgres", que Postgres exime de RLS por ser el
// dueño de la tabla — ver docs/DATABASE.md), esa protección desaparece y
// hace falta el chequeo de rol explícito en el propio código — este test
// cubre justo eso.

function crearPersonaDePrueba() {
  return crearPerfilDePrueba(`persona-prueba-${randomUUID()}@test.local`)
}

describe('actualizarDatosPersona', () => {
  it('un admin puede cambiar el nombre y el teléfono de otra persona', async () => {
    const id = await crearPersonaDePrueba()
    const nuevoNombre = `Nombre nuevo ${randomUUID()}`

    const resultado = await accionComo('admin', () =>
      actualizarDatosPersona(id, { nombre: nuevoNombre, telefono: '600123123' })
    )

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin.from('usuarios').select('personas(nombre, telefono)').eq('id', id).single()
    expect((perfil as any)?.personas?.nombre).toBe(nuevoNombre)
    expect((perfil as any)?.personas?.telefono).toBe('600123123')

    await borrarUsuarioDePrueba(id)
  })

  it('un entrenador (no admin) NO puede cambiar el nombre de otra persona', async () => {
    const id = await crearPersonaDePrueba()
    const { data: antes } = await admin.from('usuarios').select('personas(nombre)').eq('id', id).single()

    const resultado = await accionComo('entrenadorPrincipal', () =>
      actualizarDatosPersona(id, { nombre: 'Nombre no autorizado', telefono: '' })
    )

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
    const { data: despues } = await admin.from('usuarios').select('personas(nombre)').eq('id', id).single()
    expect((despues as any)?.personas?.nombre).toBe((antes as any)?.personas?.nombre)

    await borrarUsuarioDePrueba(id)
  })
})

describe('alternarActivoPersona', () => {
  it('un admin puede desactivar a otra persona', async () => {
    const id = await crearPersonaDePrueba()

    const resultado = await accionComo('admin', () => alternarActivoPersona(id, false))

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin.from('usuarios').select('activo').eq('id', id).single()
    expect(perfil?.activo).toBe(false)

    await borrarUsuarioDePrueba(id)
  })

  it('un entrenador (no admin) NO puede desactivar a otra persona', async () => {
    const id = await crearPersonaDePrueba()

    const resultado = await accionComo('entrenadorPrincipal', () => alternarActivoPersona(id, false))

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
    const { data: perfil } = await admin.from('usuarios').select('activo').eq('id', id).single()
    expect(perfil?.activo).toBe(true)

    await borrarUsuarioDePrueba(id)
  })
})

describe('enviarEnlaceRestablecerContrasenaPersona', () => {
  it('envía un email con un enlace de recuperación a la persona', async () => {
    const email = `persona-prueba-${randomUUID()}@test.local`
    const id = await crearPerfilDePrueba(email)

    const resultado = await enviarEnlaceRestablecerContrasenaPersona(email)

    expect(resultado).toEqual({ ok: true })
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)

    await borrarUsuarioDePrueba(id)
  })
})

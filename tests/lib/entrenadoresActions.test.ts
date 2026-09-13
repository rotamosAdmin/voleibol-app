import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import nodemailer from 'nodemailer'
import {
  actualizarNombreEntrenador,
  alternarActivoEntrenador,
  enviarEnlaceRestablecerContrasena,
} from '@/app/admin/entrenadores/actions'
import { accionComo } from '../setup/peticionComo'
import { admin, borrarUsuarioDePrueba, crearPerfilDePrueba } from '../setup/seedUsuarios'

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
// solo estaban protegidas por la policy RLS "Solo el admin gestiona perfiles" (hoy, tras
// la techdebt #247, "Solo el admin gestiona usuarios"). Al migrar su acceso a lib/db/
// (conexión como "postgres", que Postgres exime de RLS por ser el dueño de la tabla — ver
// docs/DATABASE.md), esa protección desapareció y hubo que añadir el chequeo de rol
// explícito en el propio código — este test cubre justo eso.

function crearEntrenadorDePrueba() {
  return crearPerfilDePrueba(`entrenador-prueba-${randomUUID()}@test.local`)
}

describe('actualizarNombreEntrenador', () => {
  it('un admin puede cambiar el nombre de otro entrenador', async () => {
    const id = await crearEntrenadorDePrueba()
    const nuevoNombre = `Nombre nuevo ${randomUUID()}`

    const resultado = await accionComo('admin', () => actualizarNombreEntrenador(id, nuevoNombre))

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin.from('usuarios').select('personas(nombre)').eq('id', id).single()
    expect((perfil as any)?.personas?.nombre).toBe(nuevoNombre)

    await borrarUsuarioDePrueba(id)
  })

  it('un entrenador (no admin) NO puede cambiar el nombre de otro entrenador', async () => {
    const id = await crearEntrenadorDePrueba()
    const { data: antes } = await admin.from('usuarios').select('personas(nombre)').eq('id', id).single()

    const resultado = await accionComo('entrenadorPrincipal', () =>
      actualizarNombreEntrenador(id, 'Nombre no autorizado')
    )

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
    const { data: despues } = await admin.from('usuarios').select('personas(nombre)').eq('id', id).single()
    expect((despues as any)?.personas?.nombre).toBe((antes as any)?.personas?.nombre)

    await borrarUsuarioDePrueba(id)
  })
})

describe('alternarActivoEntrenador', () => {
  it('un admin puede desactivar a otro entrenador', async () => {
    const id = await crearEntrenadorDePrueba()

    const resultado = await accionComo('admin', () => alternarActivoEntrenador(id, false))

    expect(resultado).toEqual({ ok: true })
    const { data: perfil } = await admin.from('usuarios').select('activo').eq('id', id).single()
    expect(perfil?.activo).toBe(false)

    await borrarUsuarioDePrueba(id)
  })

  it('un entrenador (no admin) NO puede desactivar a otro entrenador', async () => {
    const id = await crearEntrenadorDePrueba()

    const resultado = await accionComo('entrenadorPrincipal', () => alternarActivoEntrenador(id, false))

    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
    const { data: perfil } = await admin.from('usuarios').select('activo').eq('id', id).single()
    expect(perfil?.activo).toBe(true)

    await borrarUsuarioDePrueba(id)
  })
})

describe('enviarEnlaceRestablecerContrasena', () => {
  it('envía un email con un enlace de recuperación al entrenador', async () => {
    const email = `entrenador-prueba-${randomUUID()}@test.local`
    const id = await crearPerfilDePrueba(email)

    const resultado = await enviarEnlaceRestablecerContrasena(email)

    expect(resultado).toEqual({ ok: true })
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe(email)

    await borrarUsuarioDePrueba(id)
  })
})

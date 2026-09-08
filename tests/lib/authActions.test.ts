import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { iniciarSesion } from '@/lib/actions/auth'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { hashContrasena } from '@/lib/auth/contrasena'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { borrarUsuarioDePrueba } from '../setup/seedUsuarios'

const ERROR_CREDENCIALES = 'Email o contraseña incorrectos.'
const PASSWORD_CORRECTA = 'Correcta1234!'

async function crearPerfilDePrueba(passwordHash: string | null): Promise<{ id: string; email: string }> {
  const email = `iniciar-sesion-${randomUUID()}@test.local`
  const id = await conTransaccion(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      'insert into perfiles (nombre, email, password_hash) values ($1, $1, $2) returning id',
      [email, passwordHash]
    )
    return rows[0].id
  })
  return { id, email }
}

async function contarSesiones(perfilId: string): Promise<number> {
  return conTransaccion(async (client) => {
    const { rows } = await client.query<{ total: string }>(
      'select count(*)::text as total from sesiones_autenticacion where perfil_id = $1',
      [perfilId]
    )
    return Number(rows[0].total)
  })
}

describe('iniciarSesion', () => {
  it('con contraseña incorrecta devuelve credenciales inválidas y no crea sesión', async () => {
    const { id, email } = await crearPerfilDePrueba(hashContrasena(PASSWORD_CORRECTA))

    const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(email, 'Incorrecta1234!'))

    expect(resultado).toEqual({ ok: false, error: ERROR_CREDENCIALES })
    expect(await contarSesiones(id)).toBe(0)

    await borrarUsuarioDePrueba(id)
  })

  it('con password_hash NULL (perfil todavía no restablecido) devuelve credenciales inválidas', async () => {
    const { id, email } = await crearPerfilDePrueba(null)

    const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(email, 'CualquierCosa1234!'))

    expect(resultado).toEqual({ ok: false, error: ERROR_CREDENCIALES })
    expect(await contarSesiones(id)).toBe(0)

    await borrarUsuarioDePrueba(id)
  })

  it('con credenciales correctas crea una sesión', async () => {
    const { id, email } = await crearPerfilDePrueba(hashContrasena(PASSWORD_CORRECTA))

    const resultado = await almacenCookiePeticion.run('', () => iniciarSesion(email, PASSWORD_CORRECTA))

    expect(resultado).toEqual({ ok: true })
    expect(await contarSesiones(id)).toBe(1)

    await borrarUsuarioDePrueba(id)
  })

  it('un email que no existe devuelve credenciales inválidas', async () => {
    const resultado = await almacenCookiePeticion.run('', () =>
      iniciarSesion(`no-existe-${randomUUID()}@test.local`, 'CualquierCosa1234!')
    )

    expect(resultado).toEqual({ ok: false, error: ERROR_CREDENCIALES })
  })
})


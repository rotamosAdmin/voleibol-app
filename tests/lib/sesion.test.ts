import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import {
  crearSesion,
  destruirSesion,
  obtenerUsuarioActual,
  buscarSesionPorToken,
  NOMBRE_COOKIE_SESION,
} from '@/lib/auth/sesion'
import { hashToken } from '@/lib/auth/tokenHash'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, borrarUsuarioDePrueba } from '../setup/seedUsuarios'

// Nada llama todavía a lib/auth/sesion.ts desde un flujo real (sub-issue
// 120.1) — estos tests prueban el ciclo de vida directamente. crearSesion()
// no depende de que cookies().set() tenga efecto observable (el mock de
// tests/setup/mockNextHeaders.ts lo ignora), así que se llama fuera de
// almacenCookiePeticion.run(); destruirSesion()/obtenerUsuarioActual() sí
// necesitan la cookie en el almacén para leerla.

async function crearPerfilDePrueba(prefijo: string): Promise<string> {
  const email = `${prefijo}-${randomUUID()}@test.local`
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: 'Test1234!',
    email_confirm: true,
  })
  if (error || !data.user) throw new Error(`No se pudo crear el usuario de prueba: ${error?.message}`)
  return data.user.id
}

describe('crearSesion / buscarSesionPorToken / destruirSesion', () => {
  it('crea una sesión válida, la resuelve por cookie y por hash, y la destruye', async () => {
    const perfilId = await crearPerfilDePrueba('sesion')

    const token = await crearSesion(perfilId)

    expect(await buscarSesionPorToken(hashToken(token))).toBe(perfilId)

    const usuarioActual = await almacenCookiePeticion.run(`${NOMBRE_COOKIE_SESION}=${token}`, () =>
      obtenerUsuarioActual()
    )
    expect(usuarioActual).toBe(perfilId)

    await almacenCookiePeticion.run(`${NOMBRE_COOKIE_SESION}=${token}`, () => destruirSesion())

    expect(await buscarSesionPorToken(hashToken(token))).toBeNull()

    await borrarUsuarioDePrueba(perfilId)
  })

  it('sin cookie, obtenerUsuarioActual() devuelve null', async () => {
    const usuarioActual = await almacenCookiePeticion.run('', () => obtenerUsuarioActual())
    expect(usuarioActual).toBeNull()
  })

  it('una sesión expirada no se resuelve', async () => {
    const perfilId = await crearPerfilDePrueba('sesion-expirada')
    const tokenHash = hashToken(randomUUID())

    await conTransaccion(async (client) => {
      await client.query(
        `insert into sesiones_autenticacion (token_hash, perfil_id, expira_en)
         values ($1, $2, now() - interval '1 day')`,
        [tokenHash, perfilId]
      )
    })

    expect(await buscarSesionPorToken(tokenHash)).toBeNull()

    await borrarUsuarioDePrueba(perfilId)
  })
})

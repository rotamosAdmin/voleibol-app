import { describe, it, expect } from 'vitest'
import { iniciarSesion } from '@/lib/actions/auth'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { USUARIOS_PRUEBA } from './setup/seedUsuarios'

describe('usuarios de prueba', () => {
  it('el admin puede iniciar sesión (mecanismo de identidad propia) y su perfil sembrado tiene rol admin', async () => {
    const { email, password } = USUARIOS_PRUEBA.admin
    const resultado = await iniciarSesion(email, password)
    expect(resultado.ok).toBe(true)

    const rol = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ rol: string }>(
        `select pr.rol
           from usuarios u
           join persona_roles pr on pr.persona_id = u.persona_id
          where u.email = $1`,
        [email]
      )
      return rows[0]?.rol ?? null
    })
    expect(rol).toBe('admin')
  })
})

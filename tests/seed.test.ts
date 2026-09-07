import { describe, it, expect } from 'vitest'
import { clienteComo } from './setup/clienteComo'
import { admin } from './setup/seedUsuarios'

describe('usuarios de prueba', () => {
  it('el admin puede iniciar sesión y su perfil sembrado tiene rol admin', async () => {
    // La lectura de perfiles ya no se comprueba vía RLS/PostgREST (techdebt
    // #157: ver tests/rpc/politicasLecturaAutenticados.test.ts) — este test
    // solo confirma que el login funciona y que el seed dejó el rol
    // correcto, usando el cliente admin (service role) para leerlo.
    const cliente = await clienteComo('admin')
    const {
      data: { user },
    } = await cliente.auth.getUser()
    expect(user).not.toBeNull()

    const { data: perfil } = await admin.from('perfiles').select('rol').eq('id', user!.id).single()
    expect(perfil?.rol).toBe('admin')
  })
})
import { describe, it, expect } from 'vitest'
import { clienteComo } from './setup/clienteComo'

describe('usuarios de prueba', () => {
  it('el admin puede iniciar sesión y ve su propio perfil con rol admin', async () => {
    const cliente = await clienteComo('admin')
    const { data: { user } } = await cliente.auth.getUser()
    const { data: perfil } = await cliente.from('perfiles').select('rol').eq('id', user!.id).single()
    expect(perfil?.rol).toBe('admin')
  })
})
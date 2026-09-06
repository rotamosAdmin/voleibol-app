import { describe, it, expect } from 'vitest'
import { clienteComo } from '../setup/clienteComo'

// Regresión de la techdebt #150: es_admin() es la base de casi todas las
// policies del esquema y usa auth.uid() internamente, pero no tenía ningún
// test de RPC propio. Debe seguir devolviendo el mismo resultado tras
// sustituir auth.uid() por app_current_user_id() (shim no-op).

describe('es_admin', () => {
  it('devuelve true para un admin', async () => {
    const cliente = await clienteComo('admin')
    const { data, error } = await cliente.rpc('es_admin')
    expect(error).toBeNull()
    expect(data).toBe(true)
  })

  it('devuelve false para un entrenador', async () => {
    const cliente = await clienteComo('entrenadorPrincipal')
    const { data, error } = await cliente.rpc('es_admin')
    expect(error).toBeNull()
    expect(data).toBe(false)
  })
})

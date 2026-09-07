import { describe, it, expect } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'

// Regresión de la techdebt #150: es_admin() es la base de casi todas las
// policies del esquema y usa app_current_user_id() internamente, pero no
// tenía ningún test de RPC propio. Debe seguir devolviendo el mismo
// resultado tras retirar el fallback a auth.uid() (techdebt #157) — se deja
// de invocar vía un cliente JWT (que ya no tendría identidad) y se llama
// directamente por SQL fijando app.current_user_id, igual que hace la app.

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('perfiles').select('id').eq('email', email).single()
  if (error || !data) {
    throw new Error(`No se encontró el perfil de prueba "${usuario}" (${email}): ${error?.message}`)
  }
  return data.id as string
}

describe('es_admin', () => {
  it('devuelve true para un admin', async () => {
    const adminId = await idDe('admin')
    const { data, error } = await ejecutarComo(adminId, async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      return rows[0].es_admin
    })
    expect(error).toBeNull()
    expect(data).toBe(true)
  })

  it('devuelve false para un entrenador', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const { data, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      return rows[0].es_admin
    })
    expect(error).toBeNull()
    expect(data).toBe(false)
  })
})

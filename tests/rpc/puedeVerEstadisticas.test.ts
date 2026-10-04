import { describe, it, expect } from 'vitest'
import type { PoolClient } from 'pg'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'

// Feature #604: puede_ver_estadisticas() (admin, director técnico o
// responsable de material) sustituye a puede_gestionar_deportivo() en
// estadisticas_entrenadores() — permiso `verEstadisticas` de
// lib/auth/permisos.ts.

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de prueba "${usuario}" (${email}): ${error?.message}`)
  return data.id as string
}

describe('puede_ver_estadisticas', () => {
  it.each([
    ['admin', true],
    ['directorTecnico', true],
    ['responsableMaterial', true],
    ['secretaria', false],
    ['entrenadorPrincipal', false],
  ] as const)('%s → %s', async (usuario, esperado) => {
    const { data, error } = await ejecutarComo(await idDe(usuario), async (client) => {
      const { rows } = await client.query<{ puede: boolean }>('select puede_ver_estadisticas() as puede')
      return rows[0].puede
    })
    expect(error).toBeNull()
    expect(data).toBe(esperado)
  })

  it('el responsable de material no gestiona lo deportivo', async () => {
    const { data } = await ejecutarComo(await idDe('responsableMaterial'), async (client) => {
      const { rows } = await client.query<{ puede: boolean }>('select puede_gestionar_deportivo() as puede')
      return rows[0].puede
    })
    expect(data).toBe(false)
  })
})

describe('estadisticas_entrenadores', () => {
  const consulta = (client: PoolClient) => client.query("select * from estadisticas_entrenadores('2030-01-01', '2030-01-07')")

  it.each(['admin', 'directorTecnico', 'responsableMaterial'] as const)('%s la consulta', async (usuario) => {
    expect((await ejecutarComo(await idDe(usuario), consulta)).error).toBeNull()
  })

  it.each(['secretaria', 'entrenadorPrincipal'] as const)('%s no la consulta', async (usuario) => {
    expect((await ejecutarComo(await idDe(usuario), consulta)).error).not.toBeNull()
  })
})

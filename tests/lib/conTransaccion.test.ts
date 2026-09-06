import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { pool } from '@/lib/db/pool'

// Regresión de la techdebt #149: SET LOCAL (vía set_config con is_local=true)
// solo debe durar la transacción de la conexión que lo fija — si el pool
// reutilizara una conexión sin resetear la variable, una transacción vería
// el app.current_user_id de otra (fuga de identidad entre requests).

afterAll(async () => {
  await pool.end()
})

async function leerUsuarioActual(usuarioId: string | undefined) {
  return conTransaccion(async (client) => {
    // Pequeña espera para forzar el solape real de ambas transacciones
    // concurrentes en vez de que una termine antes de que empiece la otra.
    await new Promise((resolver) => setTimeout(resolver, 50))
    const { rows } = await client.query<{ valor: string | null }>(
      "select nullif(current_setting('app.current_user_id', true), '') as valor"
    )
    return rows[0].valor
  }, usuarioId)
}

describe('conTransaccion', () => {
  it('aísla app.current_user_id entre transacciones concurrentes', async () => {
    const usuarioA = randomUUID()
    const usuarioB = randomUUID()

    const [valorA, valorB] = await Promise.all([
      leerUsuarioActual(usuarioA),
      leerUsuarioActual(usuarioB),
    ])

    expect(valorA).toBe(usuarioA)
    expect(valorB).toBe(usuarioB)
  })

  it('sin usuarioId, no fija app.current_user_id', async () => {
    const valor = await leerUsuarioActual(undefined)
    expect(valor).toBeNull()
  })

  it('hace ROLLBACK y libera la conexión si el callback lanza', async () => {
    await expect(
      conTransaccion(async () => {
        throw new Error('fallo de prueba')
      })
    ).rejects.toThrow('fallo de prueba')

    // Si la conexión no se liberó, esto se quedaría colgado hasta agotar el pool.
    const valor = await leerUsuarioActual(undefined)
    expect(valor).toBeNull()
  })
})

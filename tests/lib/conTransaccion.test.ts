import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { conTransaccion, conTransaccionSistema } from '@/lib/db/conTransaccion'
import { pool } from '@/lib/db/pool'

// Regresión de la techdebt #149: SET LOCAL (vía set_config con is_local=true)
// solo debe durar la transacción de la conexión que lo fija — si el pool
// reutilizara una conexión sin resetear la variable, una transacción vería
// el app.current_user_id de otra (fuga de identidad entre requests). Desde
// la feature #583 lo mismo aplica a `app.contexto` (camino de sistema): una
// transacción de usuario nunca debe heredar el contexto de sistema.

afterAll(async () => {
  await pool.end()
})

type Contexto = { usuario: string | null; contexto: string | null; rol: string }

const LEER_CONTEXTO = `select nullif(current_setting('app.current_user_id', true), '') as usuario,
                              nullif(current_setting('app.contexto', true), '') as contexto,
                              current_user as rol`

async function leerComoUsuario(usuarioId: string): Promise<Contexto> {
  return conTransaccion(async (client) => {
    // Pequeña espera para forzar el solape real de transacciones
    // concurrentes en vez de que una termine antes de que empiece la otra.
    await new Promise((resolver) => setTimeout(resolver, 50))
    const { rows } = await client.query<Contexto>(LEER_CONTEXTO)
    return rows[0]
  }, usuarioId)
}

async function leerComoSistema(): Promise<Contexto> {
  return conTransaccionSistema(async (client) => {
    await new Promise((resolver) => setTimeout(resolver, 50))
    const { rows } = await client.query<Contexto>(LEER_CONTEXTO)
    return rows[0]
  })
}

describe('conTransaccion', () => {
  it('conecta con el rol app_voleibol, no como dueño de las tablas (feature #583)', async () => {
    const { rol } = await leerComoUsuario(randomUUID())
    expect(rol).toBe('app_voleibol')
  })

  it('aísla app.current_user_id entre transacciones concurrentes', async () => {
    const usuarioA = randomUUID()
    const usuarioB = randomUUID()

    const [valorA, valorB] = await Promise.all([leerComoUsuario(usuarioA), leerComoUsuario(usuarioB)])

    expect(valorA.usuario).toBe(usuarioA)
    expect(valorB.usuario).toBe(usuarioB)
  })

  it('una transacción de usuario no hereda el contexto de sistema de otra concurrente', async () => {
    const usuario = randomUUID()

    const [deUsuario, deSistema] = await Promise.all([leerComoUsuario(usuario), leerComoSistema()])

    expect(deUsuario).toMatchObject({ usuario, contexto: null })
    expect(deSistema).toMatchObject({ usuario: null, contexto: 'sistema' })
  })

  it('hace ROLLBACK y libera la conexión si el callback lanza', async () => {
    await expect(
      conTransaccion(async () => {
        throw new Error('fallo de prueba')
      }, randomUUID())
    ).rejects.toThrow('fallo de prueba')

    // Si la conexión no se liberó, esto se quedaría colgado hasta agotar el pool.
    const despues = await leerComoSistema()
    expect(despues.usuario).toBeNull()
  })
})

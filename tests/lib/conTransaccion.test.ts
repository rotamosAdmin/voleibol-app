import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { conLecturasAgrupadas, conTransaccion, conTransaccionSistema, fueraDeLecturasAgrupadas } from '@/lib/db/conTransaccion'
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

// Techdebt #899: las lecturas de una página comparten una transacción.
// `txid_current()` identifica la transacción: misma conexión y misma
// transacción dan el mismo valor.
async function transaccionDe(fn: (f: (client: import('pg').PoolClient) => Promise<string>) => Promise<string>): Promise<string> {
  return fn(async (client) => {
    const { rows } = await client.query<{ txid: string }>('select txid_current()::text as txid')
    return rows[0].txid
  })
}

describe('conLecturasAgrupadas', () => {
  it('las conTransaccion del mismo usuario reutilizan su transacción, también en paralelo', async () => {
    const usuario = randomUUID()
    const [a, b, c] = await conLecturasAgrupadas(
      () =>
        Promise.all([
          transaccionDe((f) => conTransaccion(f, usuario)),
          transaccionDe((f) => conTransaccion(f, usuario)),
          leerComoUsuario(usuario).then((contexto) => contexto.usuario ?? ''),
        ]),
      usuario
    )
    expect(a).toBe(b)
    expect(c).toBe(usuario)
  })

  it('las de otro usuario, las de sistema y las de fueraDeLecturasAgrupadas abren la suya', async () => {
    const usuario = randomUUID()
    const otro = randomUUID()
    const [propia, deOtro, deSistema, fuera, contextoOtro] = await conLecturasAgrupadas(
      () =>
        Promise.all([
          transaccionDe((f) => conTransaccion(f, usuario)),
          transaccionDe((f) => conTransaccion(f, otro)),
          transaccionDe((f) => conTransaccionSistema(f)),
          fueraDeLecturasAgrupadas(() => transaccionDe((f) => conTransaccion(f, usuario))),
          leerComoUsuario(otro),
        ]),
      usuario
    )
    expect(new Set([propia, deOtro, deSistema, fuera]).size).toBe(4)
    expect(contextoOtro.usuario).toBe(otro)
  })

  it('no termina hasta que acaban todas sus lecturas, aunque una falle', async () => {
    const usuario = randomUUID()
    let terminada = false
    await expect(
      conLecturasAgrupadas(
        () =>
          Promise.all([
            conTransaccion(async () => {
              throw new Error('fallo de prueba')
            }, usuario),
            conTransaccion(async (client) => {
              await new Promise((resolver) => setTimeout(resolver, 100))
              await client.query('select 1').catch(() => null)
              terminada = true
            }, usuario),
          ]),
        usuario
      )
    ).rejects.toThrow('fallo de prueba')
    expect(terminada).toBe(true)

    // La conexión volvió al pool limpia.
    const despues = await leerComoSistema()
    expect(despues.usuario).toBeNull()
  })

  it('fuera de conLecturasAgrupadas, cada conTransaccion es una transacción distinta', async () => {
    const usuario = randomUUID()
    const a = await transaccionDe((f) => conTransaccion(f, usuario))
    const b = await transaccionDe((f) => conTransaccion(f, usuario))
    expect(a).not.toBe(b)
  })
})

describe('contexto de la transacción', () => {
  it('escapa el valor que fija junto al BEGIN', async () => {
    const valor = "x'); select 1; --"
    const leido = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ valor: string }>(`select current_setting('app.current_user_id', true) as valor`)
      return rows[0].valor
    }, valor)
    expect(leido).toBe(valor)
  })
})

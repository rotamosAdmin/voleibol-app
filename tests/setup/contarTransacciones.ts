import type { PoolClient } from 'pg'
import { pool } from '@/lib/db/pool'

// Techdebt #971: cuenta en ejecución las transacciones que abre una llamada
// (una página, una acción…). `lib/db/conTransaccion.ts` abre cada una con un
// único `BEGIN; select set_config('<clave>', …, true)`, así que basta mirar
// ese primer `query` de cada cliente del pool:
//
// - `app.current_user_id` → transacción de usuario (`conTransaccion`,
//   `conLecturasAgrupadas`).
// - `app.contexto` → transacción de sistema (`conTransaccionSistema`).
//
// Una consulta que se reutiliza dentro de `conLecturasAgrupadas` no abre
// transacción y no cuenta: justo lo que se quiere vigilar.

export interface TransaccionesAbiertas {
  usuario: number
  sistema: number
}

const MARCA_PARCHEADO = Symbol('contarTransacciones.parcheado')
type ClienteParcheable = PoolClient & { [MARCA_PARCHEADO]?: true }

let medicion: TransaccionesAbiertas | null = null
let poolParcheado = false

function registrarSiEsInicioDeTransaccion(sql: unknown): void {
  if (!medicion || typeof sql !== 'string' || !sql.startsWith('BEGIN; select set_config(')) return
  if (sql.includes("'app.current_user_id'")) medicion.usuario++
  else if (sql.includes("'app.contexto'")) medicion.sistema++
}

function parchearCliente(client: ClienteParcheable): void {
  if (client[MARCA_PARCHEADO]) return
  client[MARCA_PARCHEADO] = true
  const original = client.query.bind(client) as (...argumentos: unknown[]) => unknown
  ;(client as unknown as { query: unknown }).query = (...argumentos: unknown[]) => {
    registrarSiEsInicioDeTransaccion(argumentos[0])
    return original(...argumentos)
  }
}

function parchearPool(): void {
  if (poolParcheado) return
  poolParcheado = true
  const original = pool.connect.bind(pool) as () => Promise<ClienteParcheable>
  ;(pool as unknown as { connect: unknown }).connect = async () => {
    const client = await original()
    parchearCliente(client)
    return client
  }
}

/**
 * Ejecuta `fn` y devuelve su resultado junto con las transacciones que ha
 * abierto. No admite mediciones anidadas ni en paralelo dentro del mismo
 * fichero de test (los ficheros corren en procesos distintos y no se pisan).
 */
export async function contarTransacciones<T>(
  fn: () => Promise<T>
): Promise<{ resultado: T; transacciones: TransaccionesAbiertas }> {
  if (medicion) throw new Error('contarTransacciones no admite mediciones anidadas ni simultáneas.')
  parchearPool()
  const actual: TransaccionesAbiertas = { usuario: 0, sistema: 0 }
  medicion = actual
  try {
    const resultado = await fn()
    return { resultado, transacciones: { ...actual } }
  } finally {
    medicion = null
  }
}

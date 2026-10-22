import { AsyncLocalStorage } from 'node:async_hooks'
import type { PoolClient } from 'pg'
import { pool } from './pool'

// Feature #583 (RLS real): la conexión de `pool` corre con el rol
// `app_voleibol`, que no es dueño de las tablas, así que las políticas de RLS
// se aplican de verdad. Toda transacción declara en nombre de quién corre:
//
// - `conTransaccion(fn, usuarioId)`: un usuario con sesión. Fija
//   `app.current_user_id`, que las políticas leen vía app_current_user_id().
// - `conTransaccionSistema(fn)`: un proceso sin usuario (login, sesión,
//   tokens, crons, alertas, páginas públicas). Fija `app.contexto = 'sistema'`,
//   que las políticas leen vía app_es_sistema(). Es el único camino sin
//   usuario y debe poder encontrarse con grep: usarlo solo donde de verdad no
//   hay nadie identificado todavía.
//
// Se usa set_config(..., true) en vez de `SET LOCAL ... = $1` porque SET no
// admite parámetros ligados; con is_local=true dura solo la transacción, lo
// que además la hace compatible con el Transaction pooler de Supabase (sin
// estado de sesión entre transacciones).
//
// `BEGIN` y el set_config van en un solo viaje (techdebt #899): sin
// parámetros, `pg` los manda como una consulta simple, que admite varias
// sentencias. El valor va escapado con `escapeLiteral` y la clave es una de
// las dos literales del tipo. Una lectura suelta sin BEGIN/COMMIT no es
// posible: el contexto tiene que fijarse antes de la consulta y, fuera de una
// transacción, set_config local no sobrevive a la sentencia.
async function ejecutarEnTransaccion<T>(
  fn: (client: PoolClient) => Promise<T>,
  clave: 'app.current_user_id' | 'app.contexto',
  valor: string
): Promise<T> {
  if (!pool.options.connectionString) {
    throw new Error('Falta DATABASE_URL_APP (conexión con el rol app_voleibol, ver docs/CI.md).')
  }
  const client = await pool.connect()
  try {
    await client.query(`BEGIN; select set_config('${clave}', ${client.escapeLiteral(valor)}, true)`)
    const resultado = await fn(client)
    await client.query('COMMIT')
    return resultado
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

/**
 * Transacción compartida por las lecturas de una página
 * (`conLecturasAgrupadas`). `pendientes`: lo que se está ejecutando sobre
 * `client`; la transacción no se cierra hasta que termina todo, para que
 * ninguna consulta rezagada caiga en una conexión ya devuelta al pool (y de
 * ahí, en la transacción de otra petición con otro usuario).
 */
type TransaccionAgrupada = {
  client: PoolClient
  usuarioId: string
  abierta: boolean
  pendientes: Set<Promise<unknown>>
}

const transaccionAgrupada = new AsyncLocalStorage<TransaccionAgrupada>()

/**
 * `client` con sus consultas en fila: las lecturas en paralelo de
 * `conLecturasAgrupadas` comparten la conexión, y `pg` ya no admite lanzar
 * una consulta mientras otra está en curso (obsoleto, desaparece en pg@9).
 */
function clienteEnSerie(client: PoolClient): PoolClient {
  let cola: Promise<unknown> = Promise.resolve()
  return new Proxy(client, {
    get(destino, propiedad) {
      if (propiedad === 'query') {
        return (...argumentos: unknown[]) => {
          const resultado = cola.then(() => (destino.query as (...a: unknown[]) => Promise<unknown>)(...argumentos))
          cola = resultado.catch(() => undefined)
          return resultado
        }
      }
      const valor = Reflect.get(destino, propiedad, destino)
      return typeof valor === 'function' ? valor.bind(destino) : valor
    },
  })
}

export async function conTransaccion<T>(
  fn: (client: PoolClient) => Promise<T>,
  usuarioId: string
): Promise<T> {
  const agrupada = transaccionAgrupada.getStore()
  if (agrupada?.abierta && agrupada.usuarioId === usuarioId) {
    const promesa = fn(agrupada.client)
    agrupada.pendientes.add(promesa)
    return promesa.finally(() => agrupada.pendientes.delete(promesa))
  }
  return ejecutarEnTransaccion(fn, 'app.current_user_id', usuarioId)
}

export async function conTransaccionSistema<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  return ejecutarEnTransaccion(fn, 'app.contexto', 'sistema')
}

/**
 * Las lecturas de una página en una sola transacción (techdebt #899): toda
 * llamada a `conTransaccion(…, usuarioId)` del mismo usuario que se haga
 * dentro de `fn` (también en las funciones de `lib/` que llama, y en
 * paralelo con `Promise.all`) reutiliza esta conexión en lugar de abrir otra
 * transacción. Las de otro usuario y las de sistema (`conTransaccionSistema`)
 * siguen abriendo la suya.
 *
 * Solo para lecturas. Un fallo aborta la transacción y tumba las demás
 * lecturas (como ya hacía el `Promise.all`), y lo que se escriba no se ve
 * desde otras conexiones hasta el final: lo que escribe y luego avisa (p. ej.
 * `asegurarSesionesDeHoy`) va dentro de `fueraDeLecturasAgrupadas`.
 *
 * Quien llame a una lectura de sistema anidada (`obtenerZonaClub()`) la
 * encuentra ya resuelta: se lee el club antes de tomar la conexión, para que
 * varias páginas agrupadas a la vez no se queden con todo el pool esperando
 * otra conexión.
 */
export async function conLecturasAgrupadas<T>(fn: () => Promise<T>, usuarioId: string): Promise<T> {
  // Import dinámico: lib/club.ts importa este módulo.
  const { obtenerClubActual } = await import('@/lib/club')
  await obtenerClubActual()
  return ejecutarEnTransaccion(
    async (client) => {
      const agrupada: TransaccionAgrupada = { client: clienteEnSerie(client), usuarioId, abierta: true, pendientes: new Set() }
      try {
        return await transaccionAgrupada.run(agrupada, fn)
      } finally {
        agrupada.abierta = false
        while (agrupada.pendientes.size > 0) await Promise.allSettled([...agrupada.pendientes])
      }
    },
    'app.current_user_id',
    usuarioId
  )
}

/** Ejecuta `fn` fuera de la transacción de `conLecturasAgrupadas`, con sus propias transacciones. */
export function fueraDeLecturasAgrupadas<T>(fn: () => T): T {
  return transaccionAgrupada.exit(fn)
}

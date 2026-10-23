import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { contarTransacciones } from '../setup/contarTransacciones'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { clavePuntoDeEntrada, PUBLICAS, puntosDeEntrada } from '../setup/puntosDeEntradaServidor'

// Techdebt #895: cada Server Action y cada Route Handler no públicos, llamados
// sin cookie de sesión, no abren ninguna transacción (ni de usuario ni de
// sistema): sin sesión no se llega a la base, así que no se escribe nada. Las
// acciones no devuelven `{ ok: true }` y las rutas responden 401 o 403. Los
// argumentos son UUID ficticios: una acción que valide antes de mirar la
// sesión responde con su error de validación, también sin tocar la base.
// No crea datos: no hace falta limpieza.

const ID_FICTICIO = '00000000-0000-4000-8000-000000000895'
const ARGUMENTOS = Array.from({ length: 5 }, () => ID_FICTICIO)
const parametrosRuta = { params: Promise.resolve(new Proxy({}, { get: () => ID_FICTICIO })) }

const entradas = puntosDeEntrada().filter((e) => !(clavePuntoDeEntrada(e) in PUBLICAS))

function esRedireccion(error: unknown): boolean {
  return typeof (error as { digest?: unknown })?.digest === 'string' && (error as { digest: string }).digest.startsWith('NEXT_REDIRECT')
}

async function sinSesion<T>(fn: () => Promise<T>): Promise<T> {
  return almacenCookiePeticion.run('', fn)
}

describe('sin sesión, ninguna acción ni ruta no pública llega a la base', () => {
  it.each(entradas.filter((e) => !e.esRuta).map((e) => [clavePuntoDeEntrada(e), e] as const))(
    'acción %s',
    async (_clave, entrada) => {
      const modulo = (await import(join(process.cwd(), entrada.fichero))) as Record<string, (...args: unknown[]) => Promise<unknown>>
      const { resultado, transacciones } = await contarTransacciones(() =>
        sinSesion(async () => {
          try {
            return await modulo[entrada.nombre](...ARGUMENTOS)
          } catch (error) {
            // Una redirección a /login o un argumento que no encaja rechazan la llamada igualmente.
            return esRedireccion(error) ? null : { lanzada: true }
          }
        })
      )
      expect(transacciones).toEqual({ usuario: 0, sistema: 0 })
      expect((resultado as { ok?: unknown } | null)?.ok).not.toBe(true)
    }
  )

  it.each(entradas.filter((e) => e.esRuta).map((e) => [clavePuntoDeEntrada(e), e] as const))('ruta %s', async (_clave, entrada) => {
    const modulo = (await import(join(process.cwd(), entrada.fichero))) as Record<string, (...args: unknown[]) => Promise<Response>>
    const peticion = new Request('http://localhost/api/prueba', {
      method: entrada.nombre,
      headers: { 'Content-Type': 'application/json' },
      body: entrada.nombre === 'GET' ? undefined : '{}',
    })
    const { resultado, transacciones } = await contarTransacciones(() => sinSesion(() => modulo[entrada.nombre](peticion, parametrosRuta)))
    expect(transacciones).toEqual({ usuario: 0, sistema: 0 })
    expect([401, 403]).toContain(resultado.status)
  })
})

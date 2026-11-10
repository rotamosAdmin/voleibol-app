/**
 * `next/navigation` para los scripts de `tsx` (bugfix: `npm run clupik:subir`).
 *
 * Los scripts se lanzan con `--conditions=react-server` (para `server-only`,
 * ver `docs/ARCHITECTURE.md` §Patrones), y con esa condición `react` no trae
 * `createContext`. Dentro de Next, `next/navigation` se sustituye por su
 * variante de servidor al compilar; con `tsx` no, y cargaba la del cliente
 * (`React.createContext is not a function`) en cuanto algo importaba
 * `redirect` (p. ej. `lib/auth/permisos.ts`, que importa `CompetitionService`).
 *
 * Se llama antes de cargar nada de `lib/` que pueda llegar a `permisos.ts`.
 */
import Module from 'node:module'

type ModuloConResolucion = typeof Module & {
  _resolveFilename: (peticion: string, ...resto: unknown[]) => string
}

const VARIANTE_DE_SERVIDOR = 'next/dist/client/components/navigation.react-server'

let instalado = false

export function usarNavegacionDeServidorDeNext(): void {
  if (instalado) return
  instalado = true
  const modulo = Module as ModuloConResolucion
  const original = modulo._resolveFilename
  modulo._resolveFilename = function (peticion: string, ...resto: unknown[]) {
    return original.call(this, peticion === 'next/navigation' ? VARIANTE_DE_SERVIDOR : peticion, ...resto)
  }
}

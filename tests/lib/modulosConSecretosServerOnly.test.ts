import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Techdebt #1043: los módulos que tienen secretos (conexión a Postgres, clave
// `service_role`, secreto de Google, secreto de los crons, clave del cifrado
// de la verificación en dos pasos) importan
// `server-only`, que hace fallar la compilación si un componente cliente los
// importa por error. Fuera de Next ese paquete lanza salvo con la condición
// `react-server`: los tests lo resuelven a su módulo vacío
// (`vitest.config.mts`) y los scripts de `tsx` se lanzan con
// `--conditions=react-server`. Ver docs/ARCHITECTURE.md §Patrones
// («Módulos con secretos solo en el servidor»).

const RAIZ = process.cwd()

const MODULOS_CON_SECRETOS = ['lib/db/pool.ts', 'lib/supabaseAdmin.ts', 'lib/auth/google.ts', 'lib/auth/secretoCron.ts', 'lib/auth/cifradoTotp.ts', 'lib/marcador/configuracion.ts']

describe('módulos con secretos solo en el servidor (techdebt #1043)', () => {
  it.each(MODULOS_CON_SECRETOS)('%s importa server-only', (modulo) => {
    expect(readFileSync(join(RAIZ, modulo), 'utf8')).toMatch(/^import 'server-only'$/m)
  })

  it('todo script de tsx de package.json se lanza con la condición react-server', () => {
    const { scripts } = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')) as { scripts: Record<string, string> }
    const sinCondicion = Object.entries(scripts)
      .filter(([, comando]) => /(^|\s)tsx\s/.test(comando) && !comando.includes('--conditions=react-server'))
      .map(([nombre]) => nombre)
    expect(sinCondicion).toEqual([])
  })
})

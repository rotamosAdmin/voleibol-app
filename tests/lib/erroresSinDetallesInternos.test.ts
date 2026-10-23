import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// Techdebt #894: el `message` de un error de `pg` lleva nombres de tablas,
// restricciones y a veces valores (`Key (email)=(ana@…) already exists`). Una
// Server Action o una ruta no lo devuelve al cliente: usa `accionConPermiso` /
// `traducirErrorBD` (lib/actions/), que traducen el error y registran solo su
// código. Este test falla si un fichero `'use server'` o una ruta de
// `app/api/` vuelve a concatenar `.message` en una respuesta.
//
// PENDIENTES: los módulos aún sin migrar (se migran por etapas dentro de la
// issue #894). Cada migración quita su fichero de la lista; el test también
// falla si un fichero listado ya está limpio, para que la lista solo baje.

const RAIZ = process.cwd()

const PENDIENTES = new Set<string>([
  'app/admin/operaciones/actions.ts',
  'app/admin/personas/actions.ts',
  'app/admin/personas/cuentaPersonaActions.ts',
  'app/admin/personas/deportistas/[id]/actions.ts',
  'app/admin/personas/familias/[id]/actions.ts',
  'app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts',
  'app/admin/temporadas/[id]/equipos/[equipoId]/deportistasActions.ts',
  'app/admin/temporadas/[id]/equipos/[equipoId]/horariosActions.ts',
  'app/admin/temporadas/[id]/equipos/actions.ts',
  'app/admin/temporadas/actions.ts',
  'app/admin/temporadas/competicionesCatalogoActions.ts',
  'app/admin/temporadas/competicionesCrudActions.ts',
  'app/admin/temporadas/competicionesSincronizacionActions.ts',
  'app/admin/temporadas/partidosActions.ts',
  'app/api/actualizar-competiciones/route.ts',
  'app/api/actualizar-partidos-jugados/route.ts',
  'app/api/cerrar-sesiones-vencidas/route.ts',
  'app/api/deportistas/route.ts',
  'app/api/entrenadores/route.ts',
  'app/api/familias/[id]/tutores/route.ts',
  'app/api/familias/route.ts',
  'app/api/importar-deportistas/route.ts',
  'app/api/importar-horarios/route.ts',
  'app/api/purgar-datos-vencidos/route.ts',
  'app/entrenador/cierre-pabellon/actions.ts',
  'app/entrenador/cuadrante/actions.ts',
  'app/entrenador/incidencia/nueva/actions.ts',
  'app/entrenador/partido/[id]/actions.ts',
  'app/entrenador/puntual/actions.ts',
  'app/entrenador/sesion/[id]/actions.ts',
  'lib/operaciones/crearSolicitud.ts',
])

/** `error: … .message`, `'texto' + (e as Error).message` o `${e.message}` en una plantilla. */
const FUGA = /error:[^\n]*\.message\b|['"`]\s*\+\s*\(?[\w\s]*\)?\.message\b|\$\{[^}\n]*\.message\}/

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return nombre === 'node_modules' ? [] : ficheros(ruta)
    return /\.tsx?$/.test(nombre) ? [ruta] : []
  })
}

function esAccionORuta(ruta: string, fuente: string): boolean {
  const relativa = relative(RAIZ, ruta).replace(/\\/g, '/')
  return /^(\s*['"]use server['"])/m.test(fuente.slice(0, 200)) || /^app\/api\/.*\/route\.ts$/.test(relativa)
}

describe('respuestas sin detalles internos de la base de datos', () => {
  const infractores = [...ficheros(join(RAIZ, 'app')), ...ficheros(join(RAIZ, 'lib'))].flatMap((ruta) => {
    const fuente = readFileSync(ruta, 'utf8')
    if (!esAccionORuta(ruta, fuente) || !FUGA.test(fuente)) return []
    return [relative(RAIZ, ruta).replace(/\\/g, '/')]
  })

  it('ningún fichero "use server" ni ruta nueva devuelve `.message` al cliente', () => {
    expect(infractores.filter((f) => !PENDIENTES.has(f))).toEqual([])
  })

  it('la lista de pendientes solo contiene ficheros que todavía incumplen', () => {
    expect([...PENDIENTES].filter((f) => !infractores.includes(f))).toEqual([])
  })
})

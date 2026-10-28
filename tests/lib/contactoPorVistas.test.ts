import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Techdebt #1041: `app_voleibol` no tiene `SELECT` en las columnas de contacto
// de `personas` (`telefono`, `email`, `direccion`, `fecha_nacimiento`,
// `fecha_nacimiento_solo_anio`, `mayor_de_14_sin_fecha`) ni en `usuarios.email`,
// y las credenciales (`password_hash`, `google_id`) viven en
// `credenciales_usuario`, solo del camino de sistema. Se leen por las vistas
// `personas_completas` y `usuarios_completos`: una consulta que lee esas
// columnas de la tabla falla en tiempo de ejecución con «permission denied».
// Este test la encuentra antes, sin base de datos (docs/ARCHITECTURE.md
// §Patrones, «Datos personales de mínimo privilegio»).
//
// Mira cada cadena de `app/`, `lib/`, `components/`, `layout/` y `scripts/`:
// donde lee `personas` o `usuarios` con un alias (`from personas p`), no puede
// usar `p.telefono`; sin alias, ni la columna suelta.

const raiz = process.cwd()
const CARPETAS = ['app', 'lib', 'components', 'layout', 'scripts']

const COLUMNAS = {
  personas: 'telefono|email|direccion|fecha_nacimiento|fecha_nacimiento_solo_anio|mayor_de_14_sin_fecha',
  usuarios: 'email|password_hash|google_id',
}
const VISTAS = { personas: 'personas_completas', usuarios: 'usuarios_completos' }
const PALABRAS_SQL = new Set(['on', 'where', 'join', 'left', 'right', 'inner', 'cross', 'full', 'group', 'order', 'limit', 'using', 'set', 'returning', 'for', 'union'])

function ficheros(carpeta: string): string[] {
  return readdirSync(join(raiz, carpeta), { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.(ts|tsx|mjs)$/.test(e.name))
    .map((e) => join(e.parentPath, e.name))
}

/** Cadenas (comillas y plantillas) de un fichero, con su línea. */
function cadenas(texto: string): { linea: number; contenido: string }[] {
  const resultado: { linea: number; contenido: string }[] = []
  for (const m of texto.matchAll(/`([^`]*)`|'((?:[^'\\\n]|\\.)*)'/g)) {
    resultado.push({ linea: texto.slice(0, m.index).split('\n').length, contenido: m[1] ?? m[2] })
  }
  return resultado
}

/**
 * Lecturas de la tabla (`from`/`join`, no su vista `*_completas`) que piden
 * una columna oculta: por su alias, o suelta si no lo tiene.
 */
function lecturasDeColumnasOcultas(sql: string, tabla: keyof typeof COLUMNAS): string[] {
  const columnas = COLUMNAS[tabla]
  const resultado: string[] = []
  for (const m of sql.matchAll(new RegExp(`\\b(?:from|join)\\s+(?:public\\.)?${tabla}\\b(?:\\s+(?:as\\s+)?(\\w+))?`, 'gi'))) {
    const alias = m[1] && !PALABRAS_SQL.has(m[1].toLowerCase()) ? m[1] : null
    const pedida = alias ? new RegExp(`\\b${alias}\\.(${columnas})\\b`, 'i') : new RegExp(`(?<![.\\w])(${columnas})\\b`, 'i')
    const encontrada = pedida.exec(sql)
    if (encontrada) resultado.push(encontrada[0])
  }
  return resultado
}

function infracciones(): string[] {
  const resultado: string[] = []
  for (const carpeta of CARPETAS) {
    for (const fichero of ficheros(carpeta)) {
      for (const { linea, contenido } of cadenas(readFileSync(fichero, 'utf8'))) {
        const donde = `${fichero.replace(raiz, '').replace(/\\/g, '/').replace(/^\//, '')}:${linea}`
        for (const tabla of ['personas', 'usuarios'] as const) {
          for (const columna of lecturasDeColumnasOcultas(contenido, tabla)) {
            resultado.push(`${donde} lee ${columna} de ${tabla}: usa ${VISTAS[tabla]} (o credenciales_usuario)`)
          }
        }
      }
    }
  }
  return resultado
}

describe('el contacto de personas y usuarios se lee por sus vistas', () => {
  it('ninguna consulta lee las columnas de contacto de las tablas', () => {
    expect(infracciones()).toEqual([])
  })

  it('detecta una consulta que sí las lee (el test no es ciego)', () => {
    expect(lecturasDeColumnasOcultas('select p.telefono from personas p where p.id = $1', 'personas')).toEqual(['p.telefono'])
    expect(lecturasDeColumnasOcultas('select u.nombre, u.email from personas as u', 'personas')).toEqual(['u.email'])
    expect(lecturasDeColumnasOcultas('select email from usuarios where id = $1', 'usuarios')).toEqual(['email'])
    expect(lecturasDeColumnasOcultas('select u.id from usuarios u join x on x.a = u.password_hash', 'usuarios')).toEqual(['u.password_hash'])
  })

  it('no confunde la vista, otro alias ni otra tabla', () => {
    expect(lecturasDeColumnasOcultas('select p.telefono from personas_completas p', 'personas')).toEqual([])
    expect(lecturasDeColumnasOcultas('select u.email from usuarios_completos u', 'usuarios')).toEqual([])
    expect(lecturasDeColumnasOcultas('select p.nombre, c.direccion from personas p join clubes c on c.id = p.club_id', 'personas')).toEqual([])
    expect(lecturasDeColumnasOcultas('update personas set telefono = $1 where id = $2', 'personas')).toEqual([])
    expect(lecturasDeColumnasOcultas('select c.google_id from credenciales_usuario c join usuarios u on u.id = c.usuario_id', 'usuarios')).toEqual([])
  })
})

import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// Techdebt #989: la secuencia «sesión → transacción → permiso → error» vive en
// un solo sitio, `lib/actions/accion.ts` (`accionConPermiso`, `accionConSesion`,
// `lecturaConPermiso`, `autorizarPermiso`). Una Server Action no la repite a
// mano: no importa `obtenerUsuarioActual` ni `comprobarPermiso`, y no define
// su propio `autorizar()`. Así ninguna acción nueva puede olvidar la sesión, el
// permiso o el tratamiento de errores (y #895 puede comprobarlo en un punto).
//
// Las excepciones son las acciones que no tienen sesión de usuario o cuyo
// contrato no es el de una acción con permiso; cada una lleva su motivo.

const RAIZ = process.cwd()

const EXCEPCIONES: Record<string, string> = {
  'app/arbitro/actions.ts': 'dos permisos alternativos (organizador o árbitro asignado): se comprueban dentro de `accionConSesion`',
  'lib/actions/auth.ts': 'login, cierre de sesión y recuperación de contraseña: la sesión se crea o se destruye aquí',
  'app/entrenador/actions.ts': 'solo toma la sesión y delega en lib/entrenador/*, que abre su propia transacción',
  'app/entrenador/mensaje/actions.ts': 'solo toma la sesión y delega en lib/entrenador/*, que abre su propia transacción',
  'lib/operaciones/registrarPaginaHuerfana.ts': 'solo necesita la sesión y escribe con `conTransaccionSistema`',
}

/** Importa la sesión o la comprobación de permisos a mano. */
const IMPORTA_A_MANO = /import\s*(?:type\s*)?\{[^}]*\b(?:obtenerUsuarioActual|comprobarPermiso)\b[^}]*\}\s*from/
/** Un `autorizar()` o `cuentaDeLaSesion()` propios, como los que había por módulo. */
const AUTORIZAR_PROPIO = /\bfunction\s+(?:autorizar|cuentaDeLaSesion)\s*\(/

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return nombre === 'node_modules' ? [] : ficheros(ruta)
    return /\.tsx?$/.test(nombre) ? [ruta] : []
  })
}

describe('las Server Actions usan la autorización común de lib/actions/accion.ts', () => {
  const acciones = [...ficheros(join(RAIZ, 'app')), ...ficheros(join(RAIZ, 'lib'))].flatMap((ruta) => {
    const fuente = readFileSync(ruta, 'utf8')
    if (!/^\s*['"]use server['"]/m.test(fuente.slice(0, 200))) return []
    return [{ nombre: relative(RAIZ, ruta).replace(/\\/g, '/'), fuente }]
  })

  it('ninguna Server Action importa la sesión o `comprobarPermiso` a mano', () => {
    const incumplen = acciones.filter((a) => !(a.nombre in EXCEPCIONES) && IMPORTA_A_MANO.test(a.fuente)).map((a) => a.nombre)
    expect(incumplen).toEqual([])
  })

  it('ninguna Server Action define su propio `autorizar()` / `cuentaDeLaSesion()`', () => {
    expect(acciones.filter((a) => AUTORIZAR_PROPIO.test(a.fuente)).map((a) => a.nombre)).toEqual([])
  })

  it('cada excepción sigue existiendo y sigue necesitándola', () => {
    for (const nombre of Object.keys(EXCEPCIONES)) {
      const accion = acciones.find((a) => a.nombre === nombre)
      expect(accion, `${nombre} ya no es un fichero 'use server'`).toBeDefined()
      expect(IMPORTA_A_MANO.test(accion!.fuente), `${nombre} ya no importa la sesión a mano: quítalo de EXCEPCIONES`).toBe(true)
    }
  })
})

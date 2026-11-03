import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// Techdebt #1042: quién es la persona de la petición y si su cuenta puede
// actuar (activa, sin contraseña temporal pendiente) se decide en un solo
// sitio, `lib/auth/sesion.ts`. Si otro fichero leyera la cookie o la tabla
// de sesiones por su cuenta, se saltaría esa comprobación. Y la sesión sin
// filtrar (`obtenerSesionActual`) solo la usa lo que tiene que funcionar con
// la contraseña temporal pendiente. Ver docs/ARCHITECTURE.md §Autenticación
// («Sesión»).
//
// Techdebt #1056: una sesión solo se abre en lib/auth/verificacionPendiente.ts
// (`abrirSesionTrasCredenciales`), que pide antes el código de la
// verificación en dos pasos a quien la tiene. Un `crearSesion` en otro sitio
// (un login nuevo, un enlace) se la saltaría.

/** Lo único que puede leer la cookie de sesión o `sesiones_autenticacion`, además de lib/auth/sesion.ts. */
const LEEN_LA_SESION: Record<string, string> = {
  'proxy.ts': 'resuelve la sesión al navegar con resolverSesion, y borra la de una cuenta desactivada',
}

/** Quien puede usar la sesión sin filtrar por el estado de la cuenta. */
const SESION_SIN_FILTRAR: Record<string, string> = {
  'lib/actions/auth.ts': 'cambiarContrasenaInicial: la usa precisamente quien tiene la contraseña temporal pendiente',
}

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return nombre === 'node_modules' ? [] : ficheros(ruta)
    return /\.(ts|tsx)$/.test(nombre) ? [ruta] : []
  })
}

const RAIZ = process.cwd()
const codigo = ['app', 'lib', 'components', 'layout']
  .flatMap((dir) => ficheros(join(RAIZ, dir)))
  .concat(join(RAIZ, 'proxy.ts'))
  .map((ruta) => relative(RAIZ, ruta).replace(/\\/g, '/'))
  .filter((ruta) => ruta !== 'lib/auth/sesion.ts')
  .map((ruta) => ({ ruta, texto: readFileSync(join(RAIZ, ruta), 'utf8') }))

describe('la sesión se resuelve en lib/auth/sesion.ts (techdebt #1042)', () => {
  it('nadie más lee la cookie de sesión ni la tabla de sesiones', () => {
    const fuera = codigo
      .filter(({ texto }) => /NOMBRE_COOKIE_SESION|sesiones_autenticacion|buscarSesionPorToken/.test(texto.replace(/\/\/.*$/gm, '')))
      .map(({ ruta }) => ruta)
      .filter((ruta) => !(ruta in LEEN_LA_SESION))

    expect(fuera, 'Usa obtenerUsuarioActual() de lib/auth/sesion.ts, o justifícalo en LEEN_LA_SESION').toEqual([])
  })

  it('la sesión sin filtrar por el estado de la cuenta solo la usa lo previsto', () => {
    const fuera = codigo
      .filter(({ texto }) => /obtenerSesionActual|resolverSesion\b/.test(texto))
      .map(({ ruta }) => ruta)
      .filter((ruta) => !(ruta in SESION_SIN_FILTRAR) && !(ruta in LEEN_LA_SESION))

    expect(fuera, 'Usa obtenerUsuarioActual(), que ya deja fuera las cuentas desactivadas o con contraseña temporal').toEqual([])
  })

  it('solo lib/auth/verificacionPendiente.ts abre sesiones (techdebt #1056)', () => {
    const fuera = codigo
      .filter(({ texto }) => /\bcrearSesion\b/.test(texto.replace(/\/\/.*$/gm, '')))
      .map(({ ruta }) => ruta)
      .filter((ruta) => ruta !== 'lib/auth/verificacionPendiente.ts')

    expect(fuera, 'Abre la sesión con abrirSesionTrasCredenciales(), que pide el segundo factor').toEqual([])
  })

  it('las tablas no listan ficheros que ya no lo hacen', () => {
    const usan = (ruta: string, patron: RegExp) => patron.test(codigo.find((f) => f.ruta === ruta)?.texto ?? '')
    expect(Object.keys(LEEN_LA_SESION).filter((ruta) => !usan(ruta, /NOMBRE_COOKIE_SESION|resolverSesion/))).toEqual([])
    expect(Object.keys(SESION_SIN_FILTRAR).filter((ruta) => !usan(ruta, /obtenerSesionActual/))).toEqual([])
  })
})

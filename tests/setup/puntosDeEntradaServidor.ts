import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import ts from 'typescript'

// Techdebt #895: inventario de los puntos de entrada del servidor — cada
// función exportada de un fichero `'use server'` y cada `GET`/`POST`/… de
// `app/api` — y si cada uno llega a una comprobación de sesión, de permiso o
// del secreto de los crons. Lo usan la guarda estática
// (`tests/lib/autorizacionAcciones.test.ts`) y la prueba sin sesión
// (`tests/lib/autorizacionAccionesAnonimo.test.ts`).
//
// Se recorre con el compilador de TypeScript el cuerpo de cada punto de
// entrada y el de las funciones del mismo fichero a las que llama (o que pasa
// como argumento). Los imports no se siguen: una función de `lib/` que lea la
// sesión por su cuenta no cuenta, la puerta va en el punto de entrada. La
// única excepción son los `ENVOLTORIOS`, funciones del proyecto que envuelven
// `accionConPermiso` para varias acciones de un módulo; la guarda comprueba
// que cada uno llega de verdad a una comprobación.

const RAIZ = process.cwd()

/** Comprobación → módulo del que tiene que venir (sin extensión). */
const COMPROBACIONES: Record<string, string> = {
  obtenerUsuarioActual: 'lib/auth/sesion',
  // La sesión con el estado de la cuenta sin filtrar (techdebt #1042): solo
  // la usa cambiarContrasenaInicial, que exige la marca de contraseña temporal.
  obtenerSesionActual: 'lib/auth/sesion',
  accionConSesion: 'lib/actions/accion',
  accionConPermiso: 'lib/actions/accion',
  lecturaConPermiso: 'lib/actions/accion',
  autorizarPermiso: 'lib/actions/accion',
  comprobarPermiso: 'lib/auth/permisos',
  comprobarPermisoSobrePersonas: 'lib/auth/permisos',
  exigirPermiso: 'lib/auth/permisos',
  autorizadoComoCron: 'lib/auth/secretoCron',
}

/** Envoltorios del proyecto que cuentan como comprobación: `<módulo sin extensión>#<función>`. */
export const ENVOLTORIOS = ['app/admin/ligas/ligasComun#escribirEnEdicion'] as const

/** Puntos de entrada públicos a propósito: `<fichero>#<export>` → motivo. */
export const PUBLICAS: Record<string, string> = {
  'lib/actions/auth.ts#iniciarSesion': 'login: crea la sesión',
  'lib/actions/auth.ts#cerrarSesion': 'cierre de sesión: destruye la que haya, si hay alguna',
  'lib/actions/auth.ts#solicitarRecuperacion': 'recuperación de contraseña sin sesión, con límite de intentos',
  'lib/actions/auth.ts#restablecerContrasena': 'fija la contraseña con el token de un solo uso del email',
  'lib/actions/auth.ts#aceptarInvitacion': 'fija la contraseña con el token de un solo uso de la invitación',
  'lib/actions/auth.ts#aprobarCambioEmailDesdeEnlace': 'aprobación de un cambio de email con el token de un solo uso del enlace',
  'lib/actions/auth.ts#confirmarEmailDesdeEnlace': 'cambio de email con el token de un solo uso del enlace',
  'lib/actions/auth.ts#verificarSegundoFactor': 'segundo paso del login: el token de la cookie del login a medias, con límite de intentos',
  'lib/actions/auth.ts#cancelarSegundoFactor': 'anula el login a medias de la cookie, si hay alguno',
  'app/api/auth/google/route.ts#GET': 'inicio del login con Google',
  'app/api/auth/google/callback/route.ts#GET': 'vuelta del login con Google: crea la sesión',
  'app/api/club/icono/route.ts#GET': 'icono del club (favicon), también en el login',
  'app/api/ligas/[liga]/[edicion]/clasificacion/route.ts#GET': 'API pública de liga',
  'app/api/ligas/[liga]/[edicion]/jornadas/route.ts#GET': 'API pública de liga',
  'app/api/ligas/[liga]/[edicion]/resultados/route.ts#GET': 'API pública de liga',
  'app/api/privacidad/route.ts#GET': 'política de privacidad vigente, pública',
  'app/api/visitas-web-publica/route.ts#POST': 'aviso de visita de la web pública: solo suma un recuento agregado, sin sesión ni datos de quien visita',
}

const METODOS_HTTP = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])

export interface PuntoDeEntrada {
  /** Ruta relativa a la raíz (`app/admin/ligas/actions.ts`). */
  fichero: string
  nombre: string
  esRuta: boolean
  llegaAComprobacion: boolean
}

export function clavePuntoDeEntrada(punto: Pick<PuntoDeEntrada, 'fichero' | 'nombre'>): string {
  return `${punto.fichero}#${punto.nombre}`
}

function ficheros(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(dir, entrada.name)
    if (entrada.isDirectory()) return entrada.name === 'node_modules' ? [] : ficheros(ruta)
    return /\.tsx?$/.test(entrada.name) ? [ruta] : []
  })
}

function directiva(fuente: ts.SourceFile): string | null {
  const [primera] = fuente.statements
  return primera && ts.isExpressionStatement(primera) && ts.isStringLiteral(primera.expression) ? primera.expression.text : null
}

function rutaRelativa(ruta: string): string {
  return relative(RAIZ, ruta).replace(/\\/g, '/')
}

/** Módulo de un import, relativo a la raíz y sin extensión (`lib/auth/sesion`). */
function moduloImportado(desde: string, especificador: string): string | null {
  if (especificador.startsWith('@/')) return especificador.slice(2)
  if (especificador.startsWith('.')) return rutaRelativa(resolve(dirname(desde), especificador))
  return null
}

function esExportada(nodo: ts.Node): boolean {
  return ts.canHaveModifiers(nodo) && !!ts.getModifiers(nodo)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
}

/** Funciones de nivel superior del fichero (declaradas o `const x = () => …`), y cuáles se exportan. */
function funcionesDelFichero(fuente: ts.SourceFile) {
  const funciones = new Map<string, ts.Node>()
  const exportadas: string[] = []
  for (const sentencia of fuente.statements) {
    if (ts.isFunctionDeclaration(sentencia) && sentencia.name && sentencia.body) {
      funciones.set(sentencia.name.text, sentencia.body)
      if (esExportada(sentencia)) exportadas.push(sentencia.name.text)
    } else if (ts.isVariableStatement(sentencia)) {
      for (const declaracion of sentencia.declarationList.declarations) {
        const valor = declaracion.initializer
        if (!ts.isIdentifier(declaracion.name) || !valor) continue
        if (ts.isArrowFunction(valor) || ts.isFunctionExpression(valor) || ts.isCallExpression(valor)) {
          funciones.set(declaracion.name.text, valor)
          if (esExportada(sentencia)) exportadas.push(declaracion.name.text)
        }
      }
    }
  }
  return { funciones, exportadas }
}

/** Nombres locales de las comprobaciones (y envoltorios) que importa el fichero. */
function comprobacionesImportadas(archivo: string, fuente: ts.SourceFile, conEnvoltorios: boolean): Set<string> {
  const locales = new Set<string>()
  for (const sentencia of fuente.statements) {
    if (!ts.isImportDeclaration(sentencia) || !ts.isStringLiteral(sentencia.moduleSpecifier)) continue
    const enlaces = sentencia.importClause?.namedBindings
    if (!enlaces || !ts.isNamedImports(enlaces) || sentencia.importClause?.isTypeOnly) continue
    const modulo = moduloImportado(archivo, sentencia.moduleSpecifier.text)
    for (const elemento of enlaces.elements) {
      if (elemento.isTypeOnly) continue
      const original = (elemento.propertyName ?? elemento.name).text
      const esEnvoltorio = conEnvoltorios && (ENVOLTORIOS as readonly string[]).includes(`${modulo}#${original}`)
      if (COMPROBACIONES[original] === modulo || esEnvoltorio) locales.add(elemento.name.text)
    }
  }
  return locales
}

/** Para cada función exportada del fichero, si llega a una comprobación. */
export function analizarFichero(archivo: string, conEnvoltorios = true): { directiva: string | null; exportadas: Map<string, boolean> } {
  const fuente = ts.createSourceFile(archivo, readFileSync(archivo, 'utf8'), ts.ScriptTarget.Latest, true)
  const { funciones, exportadas } = funcionesDelFichero(fuente)
  const comprobaciones = comprobacionesImportadas(archivo, fuente, conEnvoltorios)

  const llega = (nodo: ts.Node, visitadas: Set<string>): boolean => {
    let encontrada = false
    const visitar = (hijo: ts.Node) => {
      if (encontrada) return
      if (ts.isIdentifier(hijo) && !(ts.isPropertyAccessExpression(hijo.parent) && hijo.parent.name === hijo)) {
        if (comprobaciones.has(hijo.text) && ts.isCallExpression(hijo.parent) && hijo.parent.expression === hijo) {
          encontrada = true
          return
        }
        // Una función del mismo fichero, llamada o pasada como argumento.
        const local = funciones.get(hijo.text)
        if (local && !visitadas.has(hijo.text)) {
          visitadas.add(hijo.text)
          if (llega(local, visitadas)) {
            encontrada = true
            return
          }
        }
      }
      ts.forEachChild(hijo, visitar)
    }
    visitar(nodo)
    return encontrada
  }

  return {
    directiva: directiva(fuente),
    exportadas: new Map(exportadas.map((nombre) => [nombre, llega(funciones.get(nombre)!, new Set([nombre]))])),
  }
}

/** Ruta absoluta de un módulo sin extensión (`app/admin/ligas/ligasComun` → `…/ligasComun.ts`). */
export function ficheroDeModulo(modulo: string): string {
  return join(RAIZ, `${modulo}.ts`)
}

export function puntosDeEntrada(): PuntoDeEntrada[] {
  const resultado: PuntoDeEntrada[] = []
  for (const archivo of [...ficheros(join(RAIZ, 'app')), ...ficheros(join(RAIZ, 'lib'))]) {
    const fichero = rutaRelativa(archivo)
    const esRuta = fichero.startsWith('app/api/') && fichero.endsWith('/route.ts')
    // Lectura barata antes de parsear: solo interesan rutas y ficheros 'use server'.
    if (!esRuta && !/^\s*['"]use server['"]/m.test(readFileSync(archivo, 'utf8').slice(0, 200))) continue
    const analisis = analizarFichero(archivo)
    if (!esRuta && analisis.directiva !== 'use server') continue
    for (const [nombre, llegaAComprobacion] of analisis.exportadas) {
      if (esRuta && !METODOS_HTTP.has(nombre)) continue
      resultado.push({ fichero, nombre, esRuta, llegaAComprobacion })
    }
  }
  return resultado
}

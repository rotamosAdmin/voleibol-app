import { readdirSync, type Dirent } from 'node:fs'
import { join } from 'node:path'

// Comprueba si una ruta tiene una página/route handler real bajo app/,
// recorriendo el propio árbol de ficheros en vez de mantener una lista
// paralela que pueda desincronizarse (issue #371). Cacheado en memoria: las
// rutas no cambian sin un redeploy, así que basta con construir el árbol
// una vez por arranque del proceso.
//
// Solo modela las convenciones de app/ router hoy en uso en este repo:
// segmentos estáticos, segmentos dinámicos `[param]`, carpetas privadas
// `_x` y grupos de rutas `(grupo)`. Cualquier convención no modelada
// (catch-all `[...x]`, catch-all opcional `[[...x]]`, rutas interceptoras
// `(.)x`) se marca como "comodín": si el árbol se queda sin más segmentos
// que probar bajo una rama con comodín, se asume que la ruta SÍ existe —
// nunca al revés. Así, cualquier caso no cubierto aquí conserva el
// comportamiento de hoy (redirect a login) en vez de arriesgarse a decir
// "no existe" sin estar seguro.

type NodoRuta = {
  pagina: boolean
  comodin: boolean
  estatico: Map<string, NodoRuta>
  dinamico: NodoRuta | null
}

function nodoVacio(): NodoRuta {
  return { pagina: false, comodin: false, estatico: new Map(), dinamico: null }
}

function fusionar(destino: NodoRuta, origen: NodoRuta): void {
  destino.pagina = destino.pagina || origen.pagina
  destino.comodin = destino.comodin || origen.comodin
  for (const [clave, valor] of origen.estatico) {
    const existente = destino.estatico.get(clave)
    if (existente) fusionar(existente, valor)
    else destino.estatico.set(clave, valor)
  }
  if (origen.dinamico) {
    if (destino.dinamico) fusionar(destino.dinamico, origen.dinamico)
    else destino.dinamico = origen.dinamico
  }
}

const ES_PAGINA_O_RUTA = /^(page|route)\.(tsx?|jsx?)$/
const ES_SEGMENTO_DINAMICO = /^\[[^.[\]]+\]$/
const ES_SEGMENTO_ESTATICO = /^[a-zA-Z0-9_-]+$/

function construirNodo(directorio: string): NodoRuta {
  const nodo = nodoVacio()
  let entradas: Dirent<string>[]
  try {
    entradas = readdirSync(directorio, { withFileTypes: true })
  } catch {
    return nodo
  }

  for (const entrada of entradas) {
    if (entrada.isFile()) {
      if (ES_PAGINA_O_RUTA.test(entrada.name)) nodo.pagina = true
      continue
    }
    if (!entrada.isDirectory()) continue

    const nombre = entrada.name
    const ruta = join(directorio, nombre)

    if (nombre.startsWith('_') || nombre.startsWith('@')) {
      // Carpeta privada o slot paralelo: no añade un segmento de URL propio.
      continue
    }

    if (nombre.startsWith('(') && nombre.endsWith(')')) {
      // Route group: transparente, sus hijos cuelgan del mismo nivel.
      fusionar(nodo, construirNodo(ruta))
      continue
    }

    if (ES_SEGMENTO_DINAMICO.test(nombre)) {
      const hijo = construirNodo(ruta)
      if (nodo.dinamico) fusionar(nodo.dinamico, hijo)
      else nodo.dinamico = hijo
      continue
    }

    if (ES_SEGMENTO_ESTATICO.test(nombre)) {
      nodo.estatico.set(nombre, construirNodo(ruta))
      continue
    }

    // Convención no modelada (catch-all, catch-all opcional, interceptora).
    nodo.comodin = true
  }

  return nodo
}

let arbolCache: NodoRuta | null = null

function obtenerArbol(): NodoRuta {
  if (!arbolCache) arbolCache = construirNodo(join(process.cwd(), 'app'))
  return arbolCache
}

export function rutaExiste(pathname: string): boolean {
  let nodo = obtenerArbol()

  for (const segmento of pathname.split('/').filter(Boolean)) {
    const siguiente = nodo.estatico.get(segmento) ?? nodo.dinamico
    if (!siguiente) return nodo.comodin
    nodo = siguiente
  }

  return nodo.pagina || nodo.comodin
}

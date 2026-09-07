/**
 * Recorre un árbol de elementos React SIN renderizarlo (no invoca ningún
 * componente, ni siquiera los de función) buscando un texto en cualquier
 * prop (no solo `children` — muchas páginas pasan los datos ya cargados
 * como prop a un componente de fila/tarjeta, p. ej. `<FilaEquipo
 * equipo={equipo} />`, y ese texto solo "aparecería" si se renderizara de
 * verdad ese hijo). Se usa para comprobar el resultado de un Server
 * Component tipo página que devuelve componentes cliente con hooks como
 * useRouter() — renderizarlos de verdad (react-dom/server) falla fuera de
 * un App Router real montado.
 */
export function contieneTexto(nodo: unknown, texto: string, vistos = new Set<unknown>()): boolean {
  if (typeof nodo === 'string') return nodo.includes(texto)
  if (typeof nodo === 'number') return String(nodo).includes(texto)
  if (Array.isArray(nodo)) return nodo.some((n) => contieneTexto(n, texto, vistos))
  if (nodo && typeof nodo === 'object') {
    if (vistos.has(nodo)) return false
    vistos.add(nodo)
    // Elemento React (tiene `.props`): mira solo dentro de sus props.
    // Objeto de datos "normal" (p. ej. el `equipo` que se le pasa como prop
    // a <FilaEquipo equipo={equipo} />, no un elemento React): mira todos
    // sus valores directamente.
    const props = (nodo as { props?: Record<string, unknown> }).props
    const valores = props && typeof props === 'object' ? Object.values(props) : Object.values(nodo)
    return valores.some((valor) => contieneTexto(valor, texto, vistos))
  }
  return false
}

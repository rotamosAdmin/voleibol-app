/**
 * Lado de cada equipo en el marcador del set en curso (feature #1019): el
 * árbitro puede poner al visitante a la izquierda (⇄) para que el marcador
 * quede como ve la pista. Solo es interfaz: no cambia quién es local ni lo
 * que se guarda. Se recuerda por partido en ese navegador (`localStorage`).
 *
 * `localStorage` puede no estar disponible (modo privado, almacenamiento
 * bloqueado): leer devuelve `false` (local a la izquierda) y guardar no hace
 * nada, así que el cambio se aplica igual mientras el partido está abierto.
 */
export function claveLadoMarcador(partidoId: string): string {
  return `rotamos:lado-marcador:${partidoId}`
}

/** ¿Está el visitante a la izquierda en este partido? */
export function leerLadoInvertido(partidoId: string): boolean {
  try {
    return window.localStorage.getItem(claveLadoMarcador(partidoId)) === 'invertido'
  } catch {
    return false
  }
}

export function guardarLadoInvertido(partidoId: string, invertido: boolean): void {
  try {
    if (invertido) window.localStorage.setItem(claveLadoMarcador(partidoId), 'invertido')
    else window.localStorage.removeItem(claveLadoMarcador(partidoId))
  } catch {
    // Sin almacenamiento: se aplica igual mientras el partido está abierto.
  }
}

// Orden natural (numérico) por nombre de cancha/pista: "Pista 2" antes que
// "Pista 10", nunca por comparación de texto carácter a carácter (issue #86).
export function ordenarCanchas<T extends { nombre: string }>(canchas: T[]): T[] {
  return [...canchas].sort((a, b) =>
    a.nombre.localeCompare(b.nombre, 'es', { numeric: true, sensitivity: 'base' })
  )
}

export function ordenarPabellonesConCanchas<T extends { canchas: { nombre: string }[] }>(
  pabellones: T[]
): T[] {
  return pabellones.map((p) => ({ ...p, canchas: ordenarCanchas(p.canchas) }))
}

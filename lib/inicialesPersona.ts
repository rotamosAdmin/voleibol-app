/** Iniciales del avatar: nombre de pila y primer apellido ("Ana Ortiz" → "AO") — feature #723. */
export function inicialesDe(nombrePila: string, primerApellido: string): string {
  return [nombrePila, primerApellido]
    .map((parte) => parte.trim().charAt(0))
    .join('')
    .toUpperCase()
}

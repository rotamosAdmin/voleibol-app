import type { PabellonExternoDTO } from '@/lib/competiciones/proveedores/CompetitionProvider'

/**
 * Compone una única dirección postal a partir de los campos sueltos que da
 * el proveedor de competiciones (issue #509, `getPabellonesClub`) —
 * `pabellones.direccion` es un único campo de texto, igual que ya se rellena
 * a mano hoy.
 */
export function componerDireccionExterna(pabellon: PabellonExternoDTO): string {
  const codigoYPoblacion = [pabellon.codigoPostal, pabellon.poblacion].filter(Boolean).join(' ')
  return [pabellon.direccion, codigoYPoblacion].filter(Boolean).join(', ')
}

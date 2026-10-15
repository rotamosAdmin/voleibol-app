import { barajarPatrocinadores, type PatrocinadorVisible } from '@/lib/patrocinadores'
import type { DatosWebPublica } from './formato'

/**
 * Patrocinadores de la franja del pie (bugfix #823): en su orden o, con
 * «Orden aleatorio» (#819), barajados — una vez por carga de página, como
 * en la app en cada petición: `datos.json` se regenera como mucho cada hora
 * y no puede traer el orden hecho. Un `datos.json` anterior al bugfix no
 * los trae: sin franja. `logoUrl`, relativo a la carpeta del club.
 */
export function patrocinadoresWebPublica(datos: DatosWebPublica, prefijo: string, aleatorio?: () => number): PatrocinadorVisible[] {
  const lista = (datos.patrocinadores ?? []).map((p) => ({ ...p, logoUrl: `${prefijo}${p.logoUrl}` }))
  return datos.club.patrocinadoresOrdenAleatorio ? barajarPatrocinadores(lista, aleatorio) : lista
}

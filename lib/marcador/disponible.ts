import { obtenerMarcadorDirectoClub } from '@/lib/club'
import { configuracionMarcador } from './configuracion'

/**
 * La única forma de saber si hay marcador en directo (feature #1108): el club
 * lo ha activado y la instalación tiene la conexión. La usan todas las
 * pantallas y acciones que ofrecen anotar, seguir o consultan el marcador; lo
 * ya guardado en Rotamos se ve sin preguntar.
 */
export async function marcadorDisponible(): Promise<boolean> {
  return configuracionMarcador() !== null && (await obtenerMarcadorDirectoClub())
}

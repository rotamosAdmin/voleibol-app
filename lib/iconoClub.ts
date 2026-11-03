import { abrirImagen } from '@/lib/recodificarImagen'

/**
 * Lados del icono del club: favicon (32), icono de Apple (180) y los dos del
 * manifiesto de la aplicación instalable (192 y 512, feature #1015).
 */
export const LADO_FAVICON = 32
export const LADO_ICONO_APPLE = 180
export const LADO_ICONO_MANIFIESTO_PEQUENO = 192
export const LADO_ICONO_MANIFIESTO = 512

/**
 * Escudo del club como icono cuadrado PNG de `lado` px con fondo
 * transparente (feature #672). Compartido por el favicon de la app
 * (`app/api/club/icono`) y el de la web pública, que genera
 * `scripts/web-publica/generarDatos.ts` (feature #810). Lanza si `sharp` no
 * reconoce la imagen.
 */
export async function iconoClub(escudo: Buffer, lado: number): Promise<Buffer> {
  return abrirImagen(escudo)
    .resize(lado, lado, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
}

/** Iconos que se guardan a la vez: 4 lados por escudo, con holgura para el cambio de escudo. */
const ICONOS_GUARDADOS_MAXIMO = 16
const iconosGuardados = new Map<string, Promise<Buffer | null>>()

/**
 * Icono del club sin volver a leer el escudo ni a pasarlo por `sharp` en cada
 * petición (techdebt #1039: `/api/club/icono` es pública y cada petición
 * costaba una descarga de Storage y un `sharp`). Se guarda en memoria del
 * servidor por URL del escudo y lado: un escudo nuevo tiene otra URL, así
 * que no hace falta invalidar nada. Guarda la promesa, así que peticiones
 * simultáneas comparten un solo trabajo; si `leerEscudo` no devuelve nada o
 * algo falla, no se guarda y la siguiente petición lo vuelve a intentar.
 */
export function iconoClubGuardado(
  escudoUrl: string,
  lado: number,
  leerEscudo: () => Promise<Buffer | null>
): Promise<Buffer | null> {
  const clave = `${lado}|${escudoUrl}`
  const guardado = iconosGuardados.get(clave)
  if (guardado) return guardado

  const icono = leerEscudo()
    .then((escudo) => (escudo ? iconoClub(escudo, lado) : null))
    .catch((error) => {
      iconosGuardados.delete(clave)
      throw error
    })
  icono.then((resultado) => {
    if (!resultado) iconosGuardados.delete(clave)
  }, () => {})
  iconosGuardados.set(clave, icono)
  // El más antiguo sale primero (los `Map` conservan el orden de inserción).
  if (iconosGuardados.size > ICONOS_GUARDADOS_MAXIMO) iconosGuardados.delete(iconosGuardados.keys().next().value!)
  return icono
}

/** Solo para los tests: vacía lo guardado. */
export function olvidarIconosGuardados(): void {
  iconosGuardados.clear()
}

import 'server-only'

/** Lo que lee quien intenta activar el marcador sin conexión (feature #1108). */
export const ERROR_MARCADOR_SIN_CONFIGURAR = 'Falta configurar la conexión con el marcador'

export type ConfiguracionMarcador = {
  /** Origen del marcador, sin barra final. */
  url: string
  /** Credencial de este club ante el marcador: solo en código de servidor. */
  token: string
}

/**
 * La conexión de esta instalación con el marcador (`MARCADOR_URL` y
 * `MARCADOR_TOKEN`), o `null` si falta alguna o la URL no es `https` (`http`
 * solo vale contra la propia máquina: la credencial no viaja sin cifrar).
 */
export function configuracionMarcador(): ConfiguracionMarcador | null {
  const url = process.env.MARCADOR_URL?.trim()
  const token = process.env.MARCADOR_TOKEN?.trim()
  if (!url || !token || !URL.canParse(url)) return null
  const { protocol, hostname, origin } = new URL(url)
  const local = hostname === 'localhost' || hostname === '127.0.0.1'
  if (protocol !== 'https:' && !(protocol === 'http:' && local)) return null
  return { url: origin, token }
}

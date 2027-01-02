import 'server-only'
import { datosSeguros } from '@/lib/actions/erroresBD'
import { configuracionMarcador } from './configuracion'

/**
 * Cliente de las dos rutas del marcador para aplicaciones autorizadas
 * (contrato D1 y D5 del cambio `integrar-con-rotamos` de
 * `marcadorVoleibol`). Nunca lanza: el marcador es un servicio aparte y la app
 * sigue funcionando sin él.
 */

export const ESPERA_MAXIMA_MARCADOR_MS = 5_000

/** `logoUrl`: escudo del almacenamiento público de la instalación (contrato D1 del cambio `escudos-desde-rotamos`). */
export type EquipoNuevoPartido = { name: string; color?: string; logoUrl?: string }

export type NuevoPartidoMarcador = {
  /** Lo genera Rotamos y lo guarda antes de llamar: repetir no crea otro. */
  id: string
  /** El equipo A es el local. */
  teams: { A: EquipoNuevoPartido; B: EquipoNuevoPartido }
  bestOf: 3 | 5 | 'friendly'
  playAllSets?: boolean
}

export type EnlacesMarcador = { code: string; editUrl: string; followUrl: string }

/** Lo que el contrato no detalla queda `unknown`: se valida al usarlo. */
export type EstadoMarcador = {
  code: string
  status: 'pending' | 'playing' | 'finished'
  updatedAt: unknown
  setsWon: unknown
  sets: unknown
  winner: unknown
  /** Solo si se empezó a anotar con el partido ya comenzado. */
  startedAt?: unknown
  timeline: unknown
}

export type MotivoFalloMarcador =
  | 'sin-configurar'
  | 'sin-respuesta'
  /** 401: la credencial del club no vale. */
  | 'credencial'
  /** 403: clave de edición incorrecta o el partido no existe. */
  | 'rechazado'
  | 'error'

export type RespuestaMarcador<T> = { ok: true; datos: T } | { ok: false; motivo: MotivoFalloMarcador }

export function crearPartidoMarcador(partido: NuevoPartidoMarcador, claveEdicion: string) {
  return pedir<EnlacesMarcador>('/api/partner/matches', claveEdicion, partido)
}

export function consultarPartidoMarcador(id: string, claveEdicion: string) {
  return pedir<EstadoMarcador>(`/api/partner/matches/${encodeURIComponent(id)}`, claveEdicion)
}

async function pedir<T>(ruta: string, claveEdicion: string, cuerpo?: unknown): Promise<RespuestaMarcador<T>> {
  const configuracion = configuracionMarcador()
  if (!configuracion) return { ok: false, motivo: 'sin-configurar' }
  try {
    const respuesta = await fetch(`${configuracion.url}${ruta}`, {
      method: cuerpo === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: `Bearer ${configuracion.token}`,
        'X-Edit-Key': claveEdicion,
        ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      cache: 'no-store',
      // Una redirección se llevaría la clave de edición a otro sitio.
      redirect: 'error',
      signal: AbortSignal.timeout(ESPERA_MAXIMA_MARCADOR_MS),
    })
    if (!respuesta.ok) {
      console.error('marcador: respuesta', respuesta.status)
      const motivo = respuesta.status === 401 ? 'credencial' : respuesta.status === 403 ? 'rechazado' : 'error'
      return { ok: false, motivo }
    }
    return { ok: true, datos: (await respuesta.json()) as T }
  } catch (error) {
    console.error('marcador:', datosSeguros(error))
    return { ok: false, motivo: 'sin-respuesta' }
  }
}

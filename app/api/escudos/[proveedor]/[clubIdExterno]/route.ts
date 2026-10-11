import { NextResponse } from 'next/server'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { urlEscudoGuardado } from '@/lib/competiciones/escudosGuardados'

/** Un escudo guardado no cambia nunca (techdebt #738): el navegador no necesita volver a preguntar. */
const CACHE_ESCUDO_GUARDADO = 'private, max-age=2592000, immutable'

/**
 * Escudo de un club de un proveedor de competición sincronizado (issue #460,
 * "Próximo partido" del Dashboard del Jugador; issue #505 generaliza a más
 * de un proveedor). `proveedor` es `proveedores_competicion.code`
 * (`fmvb`/`rfevb`); `clubIdExterno` es el id de club en el sistema de ese
 * proveedor (`partidos.club_id_externo`/`rival_club_id_externo`,
 * `clasificaciones.club_id_externo`), no un id propio de la app.
 *
 * Techdebt #738: ya no descarga de la federación en cada petición. Redirige
 * al escudo guardado en el bucket `escudos` y solo lo pide a la federación
 * la primera vez (`urlEscudoGuardado`, carga perezosa). 404 si la federación
 * no lo tiene: el componente pinta `Shield`.
 */
export async function GET(
  _peticion: Request,
  { params }: { params: Promise<{ proveedor: string; clubIdExterno: string }> }
) {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { proveedor, clubIdExterno } = await params

  let url: string | null
  try {
    url = await urlEscudoGuardado((fn) => conTransaccion(fn, usuarioId), proveedor, clubIdExterno)
  } catch {
    url = null
  }
  if (!url) {
    return NextResponse.json({ error: 'No se ha podido obtener el escudo.' }, { status: 404 })
  }

  const respuesta = NextResponse.redirect(url, 302)
  respuesta.headers.set('Cache-Control', CACHE_ESCUDO_GUARDADO)
  return respuesta
}

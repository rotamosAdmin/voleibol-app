import { NextResponse } from 'next/server'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerEscudoDelProveedor } from '@/lib/competiciones/proveedores/construirAdaptador'

/**
 * Proxy del escudo de un club de un proveedor de competición sincronizado
 * (issue #460, "Próximo partido" del Dashboard del Jugador; issue #505
 * generaliza a más de un proveedor) — evita hotlinkear
 * `intranet.fmvoley.com`/`rfevb.fontventa.com` directamente desde el
 * navegador. `proveedor` es `proveedores_competicion.code`
 * (`fmvb`/`rfevb`); `clubIdExterno` es el id de club en el sistema de ese
 * proveedor (`partidos.club_id_externo`/`rival_club_id_externo`,
 * `clasificaciones.club_id_externo`), no un id propio de la app —
 * `obtenerEscudoDelProveedor` decide a qué adaptador preguntarle.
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

  const escudo = await obtenerEscudoDelProveedor(proveedor, clubIdExterno)
  if (!escudo) {
    return NextResponse.json({ error: 'No se ha podido obtener el escudo.' }, { status: 404 })
  }

  return new NextResponse(escudo.cuerpo, {
    headers: {
      'Content-Type': escudo.contentType,
      'Cache-Control': 'private, max-age=86400',
    },
  })
}

import { NextResponse } from 'next/server'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerEscudoFMVB } from '@/lib/competiciones/proveedores/FMVBAdapter'

/**
 * Proxy del escudo de un club de FMVB (issue #460, "Próximo partido" del
 * Dashboard del Jugador) — evita hotlinkear `intranet.fmvoley.com`
 * directamente desde el navegador. `clubIdExterno` es el id de club en el
 * sistema de FMVB (`partidos.club_id_externo`/`rival_club_id_externo`), no
 * un id propio de la app. Solo hay un proveedor de escudos hoy (FMVB); si se
 * añade otro (RFEVB), esta ruta necesitará un parámetro de proveedor.
 */
export async function GET(_peticion: Request, { params }: { params: Promise<{ clubIdExterno: string }> }) {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { clubIdExterno } = await params

  const escudo = await obtenerEscudoFMVB(clubIdExterno)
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

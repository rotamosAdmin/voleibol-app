import { NextResponse } from 'next/server'
import { obtenerClubActual } from '@/lib/club'
import { leerContenidoImagenClub } from '@/lib/imagenesClub'
import { iconoClub, LADO_FAVICON, LADO_ICONO_APPLE } from '@/lib/iconoClub'

// Lados que pide app/layout.tsx: favicon (32) e icono de Apple (180).
const TAMANOS = new Set([LADO_FAVICON, LADO_ICONO_APPLE])

/**
 * Favicon del club (feature #672): el escudo de Ajustes › Identidad
 * adaptado a icono cuadrado con fondo transparente (`iconoClub`). Pública
 * (proxy.ts): el navegador lo pide también en el login. Sin escudo, 404 — el
 * navegador muestra su icono genérico.
 */
export async function GET(peticion: Request) {
  const tamano = Number(new URL(peticion.url).searchParams.get('tam') ?? LADO_FAVICON)
  if (!TAMANOS.has(tamano)) return NextResponse.json({ error: 'Tamaño no admitido' }, { status: 400 })

  const { escudoUrl } = await obtenerClubActual()
  const escudo = escudoUrl ? await leerContenidoImagenClub(escudoUrl) : null
  if (!escudo) return NextResponse.json({ error: 'El club no tiene escudo' }, { status: 404 })

  const icono = await iconoClub(escudo, tamano)
  return new NextResponse(new Uint8Array(icono), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' },
  })
}

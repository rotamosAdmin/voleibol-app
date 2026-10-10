import sharp from 'sharp'
import { NextResponse } from 'next/server'
import { obtenerClubActual } from '@/lib/club'
import { leerContenidoImagenClub } from '@/lib/imagenesClub'

// Lados que pide app/layout.tsx: favicon (32) e icono de Apple (180).
const TAMANOS = new Set([32, 180])

/**
 * Favicon del club (feature #672): el escudo de Ajustes › Identidad
 * adaptado a icono cuadrado con fondo transparente. Pública (proxy.ts):
 * el navegador lo pide también en el login. Sin escudo, 404 — el navegador
 * muestra su icono genérico.
 */
export async function GET(peticion: Request) {
  const tamano = Number(new URL(peticion.url).searchParams.get('tam') ?? 32)
  if (!TAMANOS.has(tamano)) return NextResponse.json({ error: 'Tamaño no admitido' }, { status: 400 })

  const { escudoUrl } = await obtenerClubActual()
  const escudo = escudoUrl ? await leerContenidoImagenClub(escudoUrl) : null
  if (!escudo) return NextResponse.json({ error: 'El club no tiene escudo' }, { status: 404 })

  const icono = await sharp(escudo)
    .resize(tamano, tamano, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
  return new NextResponse(new Uint8Array(icono), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' },
  })
}

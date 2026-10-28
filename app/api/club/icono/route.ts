import { NextResponse } from 'next/server'
import { obtenerClubActual } from '@/lib/club'
import { leerContenidoImagenClub, versionIconoClub } from '@/lib/imagenesClub'
import {
  iconoClubGuardado,
  LADO_FAVICON,
  LADO_ICONO_APPLE,
  LADO_ICONO_MANIFIESTO,
  LADO_ICONO_MANIFIESTO_PEQUENO,
} from '@/lib/iconoClub'

// Lados que piden app/layout.tsx (favicon, 32, e icono de Apple, 180) y
// app/manifest.ts (192 y 512).
const TAMANOS = new Set([LADO_FAVICON, LADO_ICONO_APPLE, LADO_ICONO_MANIFIESTO_PEQUENO, LADO_ICONO_MANIFIESTO])

/**
 * Icono del club (feature #672, ampliado en la #1015): el escudo de Ajustes ›
 * Identidad adaptado a icono cuadrado con fondo transparente (`iconoClub`).
 * Pública (proxy.ts): el navegador lo pide también en el login. Sin escudo,
 * 404 — el navegador muestra su icono genérico.
 *
 * Techdebt #1039: al ser pública, no lee el escudo ni pasa `sharp` en cada
 * petición (`iconoClubGuardado`), y si la URL lleva la versión actual del
 * escudo (`v`, como la piden el layout y el manifiesto) la CDN de Vercel
 * puede guardarla un día (`s-maxage`): un escudo nuevo cambia `v`.
 */
export async function GET(peticion: Request) {
  const tamano = Number(new URL(peticion.url).searchParams.get('tam') ?? LADO_FAVICON)
  if (!TAMANOS.has(tamano)) return NextResponse.json({ error: 'Tamaño no admitido' }, { status: 400 })

  const { escudoUrl } = await obtenerClubActual()
  if (!escudoUrl) return NextResponse.json({ error: 'El club no tiene escudo' }, { status: 404 })

  const icono = await iconoClubGuardado(escudoUrl, tamano, () => leerContenidoImagenClub(escudoUrl))
  if (!icono) return NextResponse.json({ error: 'El club no tiene escudo' }, { status: 404 })

  const versionActual = new URL(peticion.url).searchParams.get('v') === versionIconoClub(escudoUrl)
  return new NextResponse(new Uint8Array(icono), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': versionActual ? 'public, max-age=86400, s-maxage=86400' : 'public, max-age=86400',
    },
  })
}

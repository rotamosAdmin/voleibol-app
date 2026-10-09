import { readFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { NextResponse } from 'next/server'
import { obtenerClubActual } from '@/lib/club'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'
import { BUCKET_IMAGENES_CLUB, rutaEnBucketClub } from '@/lib/imagenesClub'

// Lados que pide app/layout.tsx: favicon (32) e icono de Apple (180).
const TAMANOS = new Set([32, 180])

/** Contenido del escudo: de `public/` (valor inicial) o del bucket `club` — nunca de una URL arbitraria. */
async function leerEscudo(url: string): Promise<Buffer | null> {
  if (/^\/[\w.-]+$/.test(url)) {
    return readFile(path.join(process.cwd(), 'public', url)).catch(() => null)
  }
  const ruta = rutaEnBucketClub(url)
  if (!ruta) return null
  const { data } = await crearClienteSupabaseAdmin().storage.from(BUCKET_IMAGENES_CLUB).download(ruta)
  return data ? Buffer.from(await data.arrayBuffer()) : null
}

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
  const escudo = escudoUrl ? await leerEscudo(escudoUrl) : null
  if (!escudo) return NextResponse.json({ error: 'El club no tiene escudo' }, { status: 404 })

  const icono = await sharp(escudo)
    .resize(tamano, tamano, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
  return new NextResponse(new Uint8Array(icono), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' },
  })
}

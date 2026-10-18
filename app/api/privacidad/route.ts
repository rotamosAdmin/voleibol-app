import { NextResponse } from 'next/server'
import { obtenerTextoLegalVigente } from '@/lib/textosLegales'

export type PoliticaPrivacidad = { contenido: string; version: number; vigenteDesde: string }

/**
 * Política de privacidad vigente para la modal (feature #863). Pública
 * (proxy.ts), igual que la página `/privacidad`: se informa también antes de
 * tener cuenta. Es una ruta y no una Server Action para que la modal pueda
 * colgar de componentes que importa la web pública estática (que no admite
 * Server Actions, bugfix #802). `null` si el club no ha publicado ninguna.
 */
export async function GET() {
  const texto = await obtenerTextoLegalVigente('privacidad')
  const politica: PoliticaPrivacidad | null = texto
    ? { contenido: texto.contenido, version: texto.version, vigenteDesde: texto.vigenteDesde }
    : null
  return NextResponse.json(politica, { headers: { 'Cache-Control': 'no-store' } })
}

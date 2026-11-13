import { describe, it, expect } from 'vitest'
import nextConfig from '../../next.config'
import {
  CSP_SOLO_INFORME,
  NOMBRE_CABECERA_CSP,
  generarNonce,
  politicaSeguridadContenido,
} from '@/lib/cabecerasSeguridad'

// Techdebt #891: cabeceras de seguridad HTTP.

describe('next.config.ts — headers()', () => {
  it('declara las cabeceras fijas para todas las rutas', async () => {
    const reglas = await nextConfig.headers!()
    const todas = reglas.find((r) => r.source === '/:path*')
    const claves = Object.fromEntries(todas!.headers.map((h) => [h.key, h.value]))
    expect(claves['Strict-Transport-Security']).toMatch(/^max-age=\d+/)
    expect(claves['X-Content-Type-Options']).toBe('nosniff')
    expect(claves['X-Frame-Options']).toBe('DENY')
    expect(claves['Referrer-Policy']).toBe('strict-origin-when-cross-origin')
    expect(claves['Permissions-Policy']).toContain('camera=()')
  })

  it('quita el Referer en las rutas con token, detrás de la regla general', async () => {
    const reglas = await nextConfig.headers!()
    const general = reglas.findIndex((r) => r.source === '/:path*')
    for (const ruta of ['/restablecer-contrasena', '/aceptar-invitacion', '/aprobar-cambio-email', '/confirmar-email']) {
      const indice = reglas.findIndex((r) => r.source === ruta)
      expect(indice).toBeGreaterThan(general)
      expect(reglas[indice].headers).toEqual([{ key: 'Referrer-Policy', value: 'no-referrer' }])
    }
  })
})

describe('politicaSeguridadContenido', () => {
  const supabaseUrl = 'https://abc.supabase.co'

  it('solo admite scripts con el nonce y prohíbe incrustar la app', () => {
    const csp = politicaSeguridadContenido('N0NCE', { desarrollo: false, supabaseUrl })
    expect(csp).toContain("script-src 'self' 'nonce-N0NCE' 'strict-dynamic';")
    expect(csp).not.toContain('unsafe-eval')
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("object-src 'none'")
    // Solo con la CSP efectiva: en modo informe el navegador la ignora.
    expect(csp.includes('upgrade-insecure-requests')).toBe(!CSP_SOLO_INFORME)
  })

  it('admite las imágenes de Supabase Storage (solo el origen)', () => {
    const csp = politicaSeguridadContenido('n', { desarrollo: false, supabaseUrl: `${supabaseUrl}/` })
    expect(csp).toContain(`img-src 'self' blob: data: ${supabaseUrl};`)
  })

  it('en desarrollo admite eval y no fuerza https', () => {
    const csp = politicaSeguridadContenido('n', { desarrollo: true, supabaseUrl: undefined })
    expect(csp).toContain("'unsafe-eval'")
    expect(csp).not.toContain('upgrade-insecure-requests')
    expect(csp).toContain("img-src 'self' blob: data:;")
  })

  it('va efectiva, no en modo informe', () => {
    expect(CSP_SOLO_INFORME).toBe(false)
    expect(NOMBRE_CABECERA_CSP).toBe('Content-Security-Policy')
  })

  it('genera un nonce distinto cada vez', () => {
    expect(generarNonce()).not.toBe(generarNonce())
  })
})

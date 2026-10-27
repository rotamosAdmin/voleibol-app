import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { conCspEnHtml, hashesDeScriptsEnLinea, origenesDeApps, politicaWebPublica } from '@/scripts/web-publica/csp.mjs'

// Techdebt #1036: la web pública (GitHub Pages, sin cabeceras) lleva su CSP en
// un `<meta>` que `empaquetar.mjs` inserta en cada HTML, con los scripts en
// línea de Next admitidos por hash.

const INLINE = '(self.__next_f=self.__next_f||[]).push([0])'
const HASH_INLINE = `'sha256-${createHash('sha256').update(INLINE).digest('base64')}'`
const HTML = `<!DOCTYPE html><html lang="es"><head><meta charSet="utf-8"/><script src="/_next/a.js" async=""></script><script>${INLINE}</script></head><body></body></html>`

function directivas(html: string): Record<string, string> {
  const politica = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/)?.[1] ?? ''
  return Object.fromEntries(
    politica.split('; ').map((d) => {
      const [nombre, ...valores] = d.split(' ')
      return [nombre, valores.join(' ')]
    })
  )
}

describe('CSP de la web pública (techdebt #1036)', () => {
  it('admite por hash los scripts en línea y no los que tienen src', () => {
    expect(hashesDeScriptsEnLinea(HTML)).toEqual([HASH_INLINE])
  })

  it('pone el meta como primer elemento del head, con el hash, sin unsafe-inline ni eval en los scripts', () => {
    const html = conCspEnHtml(HTML, [])
    expect(html).toMatch(/<head><meta http-equiv="Content-Security-Policy"/)
    const d = directivas(html)
    expect(d['script-src']).toBe(`'self' ${HASH_INLINE}`)
    expect(d['default-src']).toBe("'self'")
    expect(d['object-src']).toBe("'none'")
    expect(d['img-src']).toBe("'self' data:")
    expect(d['connect-src']).toBe("'self'")
    expect(d['script-src']).not.toMatch(/unsafe-inline|unsafe-eval/)
  })

  it('connect-src admite solo las apps de los clubes', () => {
    const clubes = JSON.stringify([
      { slug: 'a', appUrl: 'https://rotamos-a.vercel.app/' },
      { slug: 'b', appUrl: 'https://app.club-b.es/ruta' },
      { slug: 'c' },
      { slug: 'd', appUrl: 'no es una url' },
      { slug: 'e', appUrl: 'https://rotamos-a.vercel.app' },
    ])
    expect(origenesDeApps(clubes)).toEqual(['https://app.club-b.es', 'https://rotamos-a.vercel.app'])
    expect(directivas(conCspEnHtml(HTML, origenesDeApps(clubes)))['connect-src']).toBe(
      "'self' https://app.club-b.es https://rotamos-a.vercel.app"
    )
  })

  it('sin WEB_PUBLICA_CLUBES o con un JSON roto no hay apps', () => {
    expect(origenesDeApps(undefined)).toEqual([])
    expect(origenesDeApps('{no es json')).toEqual([])
    expect(origenesDeApps('{"slug":"a"}')).toEqual([])
  })

  it('es idempotente: aplicarla dos veces deja un solo meta', () => {
    const una = conCspEnHtml(HTML, ['https://app.club.es'])
    expect(conCspEnHtml(una, ['https://app.club.es'])).toBe(una)
    expect(una.match(/Content-Security-Policy/g)).toHaveLength(1)
  })

  it('un HTML sin head falla en vez de publicarse sin CSP', () => {
    expect(() => conCspEnHtml('<html><body></body></html>', [])).toThrow(/head/)
  })

  it('la política nunca abre los scripts a cualquier origen', () => {
    const politica = politicaWebPublica({ hashesScripts: [], origenesApps: [] })
    expect(politica).not.toMatch(/script-src[^;]*(\*|https:|unsafe)/)
  })
})

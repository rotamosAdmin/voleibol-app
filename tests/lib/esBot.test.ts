import { describe, it, expect } from 'vitest'
import { esBot } from '@/lib/webPublica/esBot'

// Feature #774: el contador de visitas descarta los rastreadores conocidos.

describe('esBot', () => {
  it.each([
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0',
  ])('deja pasar un navegador: %s', (agente) => {
    expect(esBot(agente)).toBe(false)
  })

  it.each([
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; bingbot/2.0)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.0)',
    'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/126.0.0.0 Safari/537.36',
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    'curl/8.7.1',
    'python-requests/2.32.3',
    'UptimeRobot/2.0',
  ])('descarta un rastreador o herramienta: %s', (agente) => {
    expect(esBot(agente)).toBe(true)
  })

  it('descarta un user agent vacío o ausente', () => {
    expect(esBot('')).toBe(true)
    expect(esBot('   ')).toBe(true)
    expect(esBot(null)).toBe(true)
    expect(esBot(undefined)).toBe(true)
  })
})

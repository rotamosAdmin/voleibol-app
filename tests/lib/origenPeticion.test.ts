import { describe, it, expect } from 'vitest'
import { resolverOrigen } from '@/lib/origenPeticion'

const hostAjeno = new Headers({ host: 'atacante.example', 'x-forwarded-proto': 'https' })

describe('resolverOrigen (techdebt #891)', () => {
  it('con APP_URL, usa su origen aunque la petición llegue con otro Host', () => {
    const env = { APP_URL: 'https://app.club.es', NODE_ENV: 'production' }
    expect(resolverOrigen(hostAjeno, env)).toBe('https://app.club.es')
  })

  it('normaliza APP_URL a su origen (sin barra final ni ruta)', () => {
    expect(resolverOrigen(hostAjeno, { APP_URL: ' https://app.club.es/inicio/ ' })).toBe('https://app.club.es')
  })

  it('falla con una APP_URL que no es una URL', () => {
    expect(() => resolverOrigen(hostAjeno, { APP_URL: 'app.club.es' })).toThrow(/APP_URL no es una URL válida/)
  })

  it('sin APP_URL en Producción, falla en vez de usar el Host de la petición', () => {
    expect(() => resolverOrigen(hostAjeno, { NODE_ENV: 'production' })).toThrow(/Falta APP_URL/)
    expect(() => resolverOrigen(hostAjeno, { APP_URL: '  ', NODE_ENV: 'production' })).toThrow(/Falta APP_URL/)
  })

  it('sin APP_URL fuera de Producción, usa Host y x-forwarded-proto', () => {
    expect(resolverOrigen(hostAjeno, { NODE_ENV: 'development' })).toBe('https://atacante.example')
    expect(resolverOrigen(new Headers({ host: 'localhost:3000' }), { NODE_ENV: 'test' })).toBe('http://localhost:3000')
  })
})

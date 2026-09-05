import { describe, it, expect } from 'vitest'
import { GET } from '@/app/api/exportar-horarios/route'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'

describe('GET /api/exportar-horarios', () => {
  it('un admin puede exportar el CSV', async () => {
    const response = await peticionComo('admin', GET)

    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toMatch(/text\/csv/)
  })

  it('un entrenador (no admin) NO puede exportar', async () => {
    const response = await peticionComo('entrenadorPrincipal', GET)

    expect(response.status).toBe(403)
  })

  it('sin sesión no se puede exportar', async () => {
    const response = await peticionSinSesion(GET)

    expect(response.status).toBe(401)
  })
})

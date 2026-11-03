import { describe, it, expect } from 'vitest'
import { contenidoSecurityTxt, CONTACTO_SEGURIDAD } from '@/lib/securityTxt'
import { GET } from '@/app/.well-known/security.txt/route'

// Techdebt #1043: RFC 9116 exige `Contact` y `Expires` (menos de un año).
describe('security.txt', () => {
  it('lleva contacto y una caducidad de menos de un año en formato RFC 3339', () => {
    const ahora = new Date('2026-11-03T10:00:00.000Z')
    const texto = contenidoSecurityTxt(ahora)
    expect(texto).toContain(`Contact: ${CONTACTO_SEGURIDAD}`)
    const expira = /^Expires: (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)$/m.exec(texto)?.[1]
    expect(expira).toBeDefined()
    const dias = (new Date(expira!).getTime() - ahora.getTime()) / 86_400_000
    expect(dias).toBeGreaterThan(30)
    expect(dias).toBeLessThan(365)
  })

  it('la app lo sirve como texto plano', async () => {
    const respuesta = GET()
    expect(respuesta.status).toBe(200)
    expect(respuesta.headers.get('Content-Type')).toMatch(/^text\/plain/)
    expect(await respuesta.text()).toContain(`Contact: ${CONTACTO_SEGURIDAD}`)
  })
})

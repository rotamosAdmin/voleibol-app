import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { comprobarContrasenaElegida, contrasenaFiltrada, ERROR_CONTRASENA_FILTRADA } from '@/lib/auth/contrasenaFiltrada'

// Techdebt #1042: consulta de Have I Been Pwned por k-anonymity. `fetch` se
// sustituye en cada test; nunca sale a la red.

const CONTRASENA = 'Correcta1234!'
const SHA1 = createHash('sha1').update(CONTRASENA).digest('hex').toUpperCase()

function responderCon(cuerpo: string, status = 200) {
  const fetchFalso = vi.fn(async () => new Response(cuerpo, { status }))
  vi.stubGlobal('fetch', fetchFalso)
  return fetchFalso
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('contrasenaFiltrada', () => {
  it('solo envía los 5 primeros caracteres del SHA-1, con relleno', async () => {
    const fetchFalso = responderCon('')
    await contrasenaFiltrada(CONTRASENA)

    const [url, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${SHA1.slice(0, 5)}`)
    expect(url).not.toContain(SHA1.slice(5))
    expect((init.headers as Record<string, string>)['Add-Padding']).toBe('true')
  })

  it('si el sufijo aparece en el rango, está filtrada', async () => {
    responderCon(`0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n${SHA1.slice(5)}:42\r\n`)
    expect(await contrasenaFiltrada(CONTRASENA)).toBe(true)
  })

  it('una línea de relleno (0 apariciones) o un rango sin el sufijo: no está filtrada', async () => {
    responderCon(`${SHA1.slice(5)}:0\r\n`)
    expect(await contrasenaFiltrada(CONTRASENA)).toBe(false)
    responderCon('0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n')
    expect(await contrasenaFiltrada(CONTRASENA)).toBe(false)
  })

  it('si el servicio falla o no responde, se acepta la contraseña', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    responderCon('error', 503)
    expect(await contrasenaFiltrada(CONTRASENA)).toBe(false)
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new DOMException('tiempo agotado', 'TimeoutError'))))
    expect(await contrasenaFiltrada(CONTRASENA)).toBe(false)
  })
})

describe('comprobarContrasenaElegida', () => {
  it('aplica primero la longitud, sin consultar el servicio', async () => {
    const fetchFalso = responderCon('')
    expect(await comprobarContrasenaElegida('corta')).toBe('La contraseña debe tener al menos 8 caracteres.')
    expect(fetchFalso).not.toHaveBeenCalled()
  })

  it('una contraseña filtrada devuelve su error; una que no, null', async () => {
    responderCon(`${SHA1.slice(5)}:7\r\n`)
    expect(await comprobarContrasenaElegida(CONTRASENA)).toBe(ERROR_CONTRASENA_FILTRADA)
    responderCon('')
    expect(await comprobarContrasenaElegida(CONTRASENA)).toBeNull()
  })
})

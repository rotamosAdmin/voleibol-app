import { describe, it, expect, afterEach, vi } from 'vitest'
import {
  base32,
  codigoTotp,
  desdeBase32,
  esCodigoTotp,
  generarCodigosRecuperacion,
  generarSecretoTotp,
  hashCodigoRecuperacion,
  normalizarCodigo,
  pasoDe,
  pasoDelCodigo,
  uriOtpauth,
} from '@/lib/auth/totp'
import { cifrarSecretoTotp, descifrarSecretoTotp } from '@/lib/auth/cifradoTotp'
import { codigoQr } from '@/lib/auth/codigoQr'

// Techdebt #1056: TOTP (RFC 6238) sin librería, cifrado del secreto y QR.

// Vectores de prueba del apéndice B de la RFC 6238 (SHA-1): el secreto es
// «12345678901234567890» en ASCII y los códigos, las 6 últimas cifras de los
// de 8 de la tabla.
const SECRETO_RFC = base32(Buffer.from('12345678901234567890'))
const VECTORES_RFC: [number, string][] = [
  [59, '287082'],
  [1111111109, '081804'],
  [1111111111, '050471'],
  [1234567890, '005924'],
  [2000000000, '279037'],
  [20000000000, '353130'],
]

describe('TOTP (RFC 6238)', () => {
  it.each(VECTORES_RFC)('a los %i segundos el código es %s', (segundos, esperado) => {
    expect(codigoTotp(SECRETO_RFC, pasoDe(segundos * 1000))).toBe(esperado)
  })

  it('base32 ida y vuelta, sin relleno y sin distinguir mayúsculas', () => {
    const datos = Buffer.from('cualquier secreto de prueba')
    expect(desdeBase32(base32(datos).toLowerCase())).toEqual(datos)
    expect(base32(Buffer.from('foobar'))).toBe('MZXW6YTBOI')
  })

  it('un secreto nuevo son 160 bits en base32', () => {
    const secreto = generarSecretoTotp()
    expect(secreto).toMatch(/^[A-Z2-7]{32}$/)
    expect(desdeBase32(secreto)).toHaveLength(20)
    expect(generarSecretoTotp()).not.toBe(secreto)
  })

  it('acepta el código del paso actual y de uno a cada lado, no más', () => {
    const ahora = 1_800_000_000_000
    const paso = pasoDe(ahora)
    const secreto = generarSecretoTotp()
    expect(pasoDelCodigo(secreto, codigoTotp(secreto, paso), ahora)).toBe(paso)
    expect(pasoDelCodigo(secreto, codigoTotp(secreto, paso - 1), ahora)).toBe(paso - 1)
    expect(pasoDelCodigo(secreto, codigoTotp(secreto, paso + 1), ahora)).toBe(paso + 1)
    // Otro paso puede coincidir por azar (1 entre un millón): se elige uno que no.
    const lejano = [paso - 2, paso + 2, paso - 10].find((p) => ![paso - 1, paso, paso + 1].some((q) => codigoTotp(secreto, q) === codigoTotp(secreto, p)))!
    expect(pasoDelCodigo(secreto, codigoTotp(secreto, lejano), ahora)).toBeNull()
  })

  it('solo 6 cifras cuentan como código de la app', () => {
    expect(esCodigoTotp(normalizarCodigo('123 456'))).toBe(true)
    expect(esCodigoTotp('12345')).toBe(false)
    expect(esCodigoTotp('abcde-fghij')).toBe(false)
    expect(pasoDelCodigo(generarSecretoTotp(), 'abcdef')).toBeNull()
  })

  it('el enlace otpauth lleva el emisor y la cuenta codificados', () => {
    const uri = uriOtpauth('JBSWY3DPEHPK3PXP', 'Club Voleibol Collado Villalba', 'ana@club.test')
    expect(uri).toMatch(/^otpauth:\/\/totp\/Club%20Voleibol%20Collado%20Villalba:ana%40club\.test\?/)
    const params = new URL(uri).searchParams
    expect(params.get('secret')).toBe('JBSWY3DPEHPK3PXP')
    expect(params.get('issuer')).toBe('Club Voleibol Collado Villalba')
    // Valores por defecto: fuera, para que el QR sea menos denso; espacios sin `+`.
    expect(uri).not.toMatch(/algorithm|digits|period|\+/)
  })
})

describe('códigos de recuperación', () => {
  it('10 códigos distintos «xxxxx-xxxxx»', () => {
    const codigos = generarCodigosRecuperacion()
    expect(codigos).toHaveLength(10)
    expect(new Set(codigos).size).toBe(10)
    for (const codigo of codigos) expect(codigo).toMatch(/^[a-z2-7]{5}-[a-z2-7]{5}$/)
  })

  it('el hash no depende de cómo se escriba el código', () => {
    expect(hashCodigoRecuperacion('ABCDE FGHIJ')).toBe(hashCodigoRecuperacion('abcde-fghij'))
    expect(hashCodigoRecuperacion('abcde-fghij')).not.toContain('abcde')
  })
})

describe('cifrado del secreto', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('ida y vuelta con la clave del club, distinto cada vez', () => {
    vi.stubEnv('TOTP_CLAVE_CIFRADO', 'a'.repeat(64))
    const cifrado = cifrarSecretoTotp('JBSWY3DPEHPK3PXP')
    expect(cifrado).toMatch(/^v1:/)
    expect(cifrado).not.toContain('JBSWY3DPEHPK3PXP')
    expect(cifrarSecretoTotp('JBSWY3DPEHPK3PXP')).not.toBe(cifrado)
    expect(descifrarSecretoTotp(cifrado)).toBe('JBSWY3DPEHPK3PXP')
  })

  it('con otra clave o manipulado no se descifra', () => {
    vi.stubEnv('TOTP_CLAVE_CIFRADO', 'a'.repeat(64))
    const cifrado = cifrarSecretoTotp('JBSWY3DPEHPK3PXP')
    const [version, iv, etiqueta, datos] = cifrado.split(':')
    const manipulado = [version, iv, etiqueta, Buffer.from('X' + Buffer.from(datos, 'base64').toString('latin1').slice(1), 'latin1').toString('base64')].join(':')
    expect(() => descifrarSecretoTotp(manipulado)).toThrow()

    vi.stubEnv('TOTP_CLAVE_CIFRADO', 'b'.repeat(64))
    expect(() => descifrarSecretoTotp(cifrado)).toThrow()
  })

  it('sin clave válida avisa con un mensaje propio, sin cifrar nada', () => {
    vi.stubEnv('TOTP_CLAVE_CIFRADO', '')
    expect(() => cifrarSecretoTotp('JBSWY3DPEHPK3PXP')).toThrow(/no está configurada en el servidor/)
    vi.stubEnv('TOTP_CLAVE_CIFRADO', 'corta')
    expect(() => cifrarSecretoTotp('JBSWY3DPEHPK3PXP')).toThrow(/no está configurada en el servidor/)
  })
})

describe('código QR', () => {
  it('un trazado de módulos cuadrados del tamaño del QR', () => {
    const qr = codigoQr(uriOtpauth('JBSWY3DPEHPK3PXP', 'Club', 'ana@club.test'))
    expect(qr.tamano).toBeGreaterThanOrEqual(21)
    expect((qr.tamano - 17) % 4).toBe(0)
    expect(qr.path).toMatch(/^(M\d+ \d+h1v1h-1z)+$/)
    // Las tres esquinas de posicionamiento empiezan con un módulo oscuro.
    expect(qr.path).toContain('M0 0h1v1h-1z')
    expect(qr.path).toContain(`M${qr.tamano - 1} 0h1v1h-1z`)
  })
})

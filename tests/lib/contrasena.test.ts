import { describe, it, expect } from 'vitest'
import { randomBytes, scryptSync } from 'node:crypto'
import { hashContrasena, necesitaRehash, verificarContrasena } from '@/lib/auth/contrasena'
import { validarContrasenaNueva } from '@/lib/auth/validarContrasena'

describe('hashContrasena / verificarContrasena', () => {
  it('un hash correcto se verifica', async () => {
    const hash = await hashContrasena('Test1234!')
    expect(await verificarContrasena('Test1234!', hash)).toBe(true)
  })

  it('una contraseña incorrecta no se verifica', async () => {
    const hash = await hashContrasena('Test1234!')
    expect(await verificarContrasena('OtraCosa!', hash)).toBe(false)
  })

  it('dos hashes de la misma contraseña no coinciden (salt distinto)', async () => {
    const hashA = await hashContrasena('Test1234!')
    const hashB = await hashContrasena('Test1234!')
    expect(hashA).not.toBe(hashB)
  })

  it('un hash con formato inválido se rechaza sin lanzar', async () => {
    await expect(verificarContrasena('Test1234!', 'sin-separador')).resolves.toBe(false)
    expect(await verificarContrasena('Test1234!', '')).toBe(false)
    expect(await verificarContrasena('Test1234!', ':')).toBe(false)
    expect(await verificarContrasena('Test1234!', 'salt:zzzz-no-es-hex')).toBe(false)
  })

  // Techdebt #1042: los hashes de antes, "salt:hash" con los parámetros por
  // defecto de Node, siguen valiendo hasta que el login los rehashea.
  it('un hash guardado con el formato antiguo salt:hash sigue verificándose', async () => {
    const salt = randomBytes(16).toString('hex')
    const guardado = `${salt}:${scryptSync('Test1234!', salt, 64).toString('hex')}`
    expect(await verificarContrasena('Test1234!', guardado)).toBe(true)
    expect(await verificarContrasena('OtraCosa!', guardado)).toBe(false)
  })

  it('un hash nuevo lleva los parámetros de OWASP (N = 2^17) en el propio hash', async () => {
    const hash = await hashContrasena('Test1234!')
    expect(hash).toMatch(/^scrypt\$131072\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/)
  })

  it('verifica con los parámetros guardados en el hash, no con los actuales', async () => {
    const salt = randomBytes(16).toString('hex')
    const guardado = `scrypt$1024$8$1$${salt}$${scryptSync('Test1234!', salt, 64, { N: 1024, r: 8, p: 1 }).toString('hex')}`
    expect(await verificarContrasena('Test1234!', guardado)).toBe(true)
    expect(await verificarContrasena('OtraCosa!', guardado)).toBe(false)
  })

  it('rechaza sin calcular un hash con parámetros imposibles o desmesurados', async () => {
    const hash = 'ab'.repeat(64)
    expect(await verificarContrasena('Test1234!', `scrypt$1000$8$1$salt$${hash}`)).toBe(false)
    expect(await verificarContrasena('Test1234!', `scrypt$${2 ** 24}$8$1$salt$${hash}`)).toBe(false)
    expect(await verificarContrasena('Test1234!', `scrypt$-2$8$1$salt$${hash}`)).toBe(false)
    expect(await verificarContrasena('Test1234!', `scrypt$16384$8$1$salt`)).toBe(false)
    expect(await verificarContrasena('Test1234!', `scrypt$16384$8$1$salt$zz`)).toBe(false)
  })
})

describe('necesitaRehash', () => {
  it('el formato antiguo y los parámetros más débiles que los actuales lo necesitan; un hash nuevo no', async () => {
    expect(necesitaRehash(`${'ab'.repeat(16)}:${'cd'.repeat(64)}`)).toBe(true)
    expect(necesitaRehash(`scrypt$16384$8$1$${'ab'.repeat(16)}$${'cd'.repeat(64)}`)).toBe(true)
    expect(necesitaRehash(await hashContrasena('Test1234!'))).toBe(false)
  })

  it('un hash ilegible no se toca', () => {
    expect(necesitaRehash('sin-separador')).toBe(false)
  })
})

describe('validarContrasenaNueva', () => {
  it('rechaza menos de 8 caracteres, vacía o que no sea texto', () => {
    expect(validarContrasenaNueva('1234567')).toBe('La contraseña debe tener al menos 8 caracteres.')
    expect(validarContrasenaNueva('')).toBe('La contraseña debe tener al menos 8 caracteres.')
    expect(validarContrasenaNueva(undefined)).toBe('La contraseña debe tener al menos 8 caracteres.')
  })

  it('rechaza más de 128 caracteres', () => {
    expect(validarContrasenaNueva('a'.repeat(129))).toBe('La contraseña no puede tener más de 128 caracteres.')
  })

  it('acepta entre 8 y 128 caracteres', () => {
    expect(validarContrasenaNueva('12345678')).toBeNull()
    expect(validarContrasenaNueva('a'.repeat(128))).toBeNull()
  })
})

import { describe, it, expect } from 'vitest'
import { randomBytes, scryptSync } from 'node:crypto'
import { hashContrasena, verificarContrasena } from '@/lib/auth/contrasena'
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

  // Las contraseñas ya guardadas se calcularon con scryptSync: el formato
  // salt:hash y los parámetros no cambian.
  it('un hash guardado con el formato salt:hash de scryptSync sigue verificándose', async () => {
    const salt = randomBytes(16).toString('hex')
    const guardado = `${salt}:${scryptSync('Test1234!', salt, 64).toString('hex')}`
    expect(await verificarContrasena('Test1234!', guardado)).toBe(true)
    expect(await verificarContrasena('OtraCosa!', guardado)).toBe(false)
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

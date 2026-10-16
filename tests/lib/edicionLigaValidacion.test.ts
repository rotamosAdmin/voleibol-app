import { describe, it, expect } from 'vitest'
import { validarPabellonExterno, validarCanchasDelClub } from '@/lib/ligas/pabellonesLiga'
import { mismoNombre, validarParticipanteExterno } from '@/lib/ligas/participantesLiga'

// Feature #829: validación pura de participantes y pabellones de una edición de liga.

describe('validarParticipanteExterno', () => {
  it('acepta nombre y club y los recorta', () => {
    expect(validarParticipanteExterno({ nombre: '  Club X   1 ', clubNombre: ' Club X ' })).toEqual({
      ok: true,
      participante: { nombre: 'Club X 1', clubNombre: 'Club X' },
    })
  })

  it('exige el club y el nombre', () => {
    const resultado = validarParticipanteExterno({ nombre: 'Club X 1', clubNombre: '   ' })
    expect(resultado).toEqual({ ok: false, errores: { clubNombre: 'El club es obligatorio.' } })
    expect(validarParticipanteExterno({})).toMatchObject({ ok: false, errores: { nombre: expect.any(String), clubNombre: expect.any(String) } })
  })

  it('rechaza textos demasiado largos y entradas que no son objeto', () => {
    expect(validarParticipanteExterno({ nombre: 'x'.repeat(81), clubNombre: 'C' })).toMatchObject({
      ok: false,
      errores: { nombre: expect.stringContaining('80') },
    })
    expect(validarParticipanteExterno(null)).toMatchObject({ ok: false })
  })

  it('compara nombres sin distinguir mayúsculas', () => {
    expect(mismoNombre(' ADULTOS 1', 'adultos 1 ')).toBe(true)
    expect(mismoNombre('ADULTOS 1', 'ADULTOS 2')).toBe(false)
  })
})

describe('validarPabellonExterno', () => {
  const valido = { nombre: 'Pabellón Norte', direccion: 'Calle Mayor 1', cancha1Nombre: 'Cancha 1', cancha2Nombre: 'Cancha 2' }

  it('acepta un pabellón completo', () => {
    expect(validarPabellonExterno(valido)).toEqual({ ok: true, pabellon: valido })
  })

  it('exige nombre, dirección y las dos canchas', () => {
    const resultado = validarPabellonExterno({ nombre: '', direccion: ' ', cancha1Nombre: '', cancha2Nombre: '' })
    expect(resultado).toMatchObject({
      ok: false,
      errores: { nombre: expect.any(String), direccion: expect.any(String), cancha1Nombre: expect.any(String), cancha2Nombre: expect.any(String) },
    })
  })

  it('las dos canchas deben llamarse distinto', () => {
    expect(validarPabellonExterno({ ...valido, cancha2Nombre: 'cancha 1' })).toEqual({
      ok: false,
      errores: { cancha2Nombre: 'Las dos canchas deben tener nombres distintos.' },
    })
  })
})

describe('validarCanchasDelClub', () => {
  it('la segunda cancha es opcional', () => {
    expect(validarCanchasDelClub('a', '')).toEqual({ ok: true, cancha1Id: 'a', cancha2Id: null })
    expect(validarCanchasDelClub('a', null)).toEqual({ ok: true, cancha1Id: 'a', cancha2Id: null })
  })

  it('exige la primera y que las dos sean distintas', () => {
    expect(validarCanchasDelClub('', 'b')).toMatchObject({ ok: false })
    expect(validarCanchasDelClub('a', 'a')).toMatchObject({ ok: false })
    expect(validarCanchasDelClub('a', 'b')).toEqual({ ok: true, cancha1Id: 'a', cancha2Id: 'b' })
  })
})

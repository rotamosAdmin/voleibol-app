import { describe, it, expect } from 'vitest'
import { leerCSV } from '@/lib/csv'
import {
  COLUMNAS_IMPORTAR_DEPORTISTAS,
  PLANTILLA_IMPORTAR_DEPORTISTAS,
  interpretarFilaDeportista,
  interpretarCapitania,
  interpretarPosicion,
  type ColumnaImportarDeportistas,
} from '@/lib/deportista/importarDeportistas'

function fila(valores: Partial<Record<ColumnaImportarDeportistas, string>>) {
  return interpretarFilaDeportista((c) => valores[c] ?? '')
}

describe('leerCSV', () => {
  it('quita el BOM, detecta ";" y respeta comillas con el separador dentro', () => {
    expect(leerCSV('﻿a;b\r\n"x;y";"con ""comillas"""\r\n')).toEqual([['a', 'b'], ['x;y', 'con "comillas"']])
  })

  it('detecta "," cuando la cabecera la usa más que ";"', () => {
    expect(leerCSV('a,b\n1,"2,3"')).toEqual([['a', 'b'], ['1', '2,3']])
  })
})

describe('interpretarPosicion', () => {
  it.each([
    ['colocador', 'colocador'],
    ['Colocadora', 'colocador'],
    ['Colocador/a', 'colocador'],
    ['LÍBERO', 'libero'],
    ['líbera', 'libero'],
    ['receptor_atacante', 'receptor_atacante'],
    ['Receptora atacante', 'receptor_atacante'],
    ['Receptor/a-atacante', 'receptor_atacante'],
    ['Opuesta', 'opuesto'],
    ['central', 'central'],
  ])('"%s" → %s', (texto, esperado) => {
    expect(interpretarPosicion(texto)).toBe(esperado)
  })

  it('devuelve null para una posición que no existe', () => {
    expect(interpretarPosicion('portera')).toBeNull()
  })
})

describe('interpretarFilaDeportista', () => {
  // Feature #144: sin columna de usuario; la cuenta sale del email o de crear_cuenta.
  it('sin email ni crear_cuenta no crea cuenta; con email o con "sí" en crear_cuenta, sí', () => {
    expect(fila({ nombre: 'Ana', apellido1: 'Ruiz' }).fila).toMatchObject({ crearCuenta: false, equipo: null, dorsal: null, posiciones: [] })
    expect(fila({ nombre: 'Ana', apellido1: 'Ruiz', email: 'a@b.c' }).fila).toMatchObject({ crearCuenta: true, email: 'a@b.c' })
    expect(fila({ nombre: 'Ana', apellido1: 'Ruiz', crear_cuenta: 'Sí' }).fila).toMatchObject({ crearCuenta: true, email: '' })
  })

  it('lee nombre, apellido1 y apellido2 por separado', () => {
    expect(fila({ nombre: 'José Luis', apellido1: 'García', apellido2: 'Rodríguez' }).fila).toMatchObject({
      nombre: 'José Luis',
      primerApellido: 'García',
      segundoApellido: 'Rodríguez',
    })
  })

  it('crear_cuenta con un valor no válido: error', () => {
    expect(fila({ nombre: 'Ana', apellido1: 'Ruiz', crear_cuenta: 'quizá' }).error).toMatch(/crear_cuenta/)
  })

  it.each(['sí', 'Si', 'x', '1', 'TRUE'])('mayor_de_14 = "%s" cuenta como sí', (valor) => {
    expect(fila({ nombre: 'Ana', mayor_de_14: valor }).fila?.mayorDe14SinFecha).toBe(true)
  })

  it.each(['', 'no', '0'])('mayor_de_14 = "%s" cuenta como no', (valor) => {
    expect(fila({ nombre: 'Ana', mayor_de_14: valor }).fila?.mayorDe14SinFecha).toBe(false)
  })

  it('posición principal + otras separadas por comas', () => {
    expect(fila({ nombre: 'Ana', equipo: 'Infantil', dorsal: '10', posicion_principal: 'Central', otras_posiciones: 'Opuesta, líbero' }).fila).toMatchObject({
      dorsal: 10,
      posiciones: [
        { posicion: 'central', esPrincipal: true },
        { posicion: 'opuesto', esPrincipal: false },
        { posicion: 'libero', esPrincipal: false },
      ],
    })
  })

  it.each([
    [{ mayor_de_14: 'quizá' }, /mayor_de_14/],
    [{ dorsal: '3' }, /junto con un equipo/],
    [{ posicion_principal: 'Central' }, /junto con un equipo/],
    [{ equipo: 'Infantil', dorsal: '-1' }, /dorsal válido/],
    [{ equipo: 'Infantil', dorsal: '1234' }, /dorsal válido/],
    [{ equipo: 'Infantil', otras_posiciones: 'Central' }, /posición principal/],
    [{ equipo: 'Infantil', posicion_principal: 'Portera' }, /no es una posición válida/],
    [{ equipo: 'Infantil', posicion_principal: 'Central', otras_posiciones: 'central' }, /repetida/],
    [{ capitania: 'Capitana' }, /junto con un equipo/],
    [{ equipo: 'Infantil', capitania: 'Presidenta' }, /no es un valor válido para capitania/],
  ] as const)('%o da error', (valores, mensaje) => {
    expect(fila({ nombre: 'Ana', ...valores }).error).toMatch(mensaje)
  })
})

describe('capitanía (feature #640)', () => {
  it.each([
    ['Capitán', 'capitan'],
    ['capitana', 'capitan'],
    ['Capitán/a', 'capitan'],
    ['C', 'capitan'],
    ['Subcapitana', 'subcapitan'],
    ['SUBCAPITÁN', 'subcapitan'],
    ['sc', 'subcapitan'],
  ])('"%s" es %s', (texto, esperado) => {
    expect(interpretarCapitania(texto)).toBe(esperado)
  })

  it('vacía es sin capitanía', () => {
    expect(fila({ nombre: 'Ana', equipo: 'Infantil' }).fila?.capitania).toBeNull()
    expect(fila({ nombre: 'Ana', equipo: 'Infantil', capitania: 'Capitana' }).fila?.capitania).toBe('capitan')
  })
})

describe('PLANTILLA_IMPORTAR_DEPORTISTAS', () => {
  it('tiene la cabecera exacta y filas con el mismo número de columnas', () => {
    const filas = leerCSV(PLANTILLA_IMPORTAR_DEPORTISTAS.join('\r\n'))
    expect(filas[0]).toEqual([...COLUMNAS_IMPORTAR_DEPORTISTAS])
    // Feature #144: nombre y apellidos por separado, sin el usuario de la cuenta.
    expect(filas[0].slice(0, 3)).toEqual(['nombre', 'apellido1', 'apellido2'])
    expect(filas[0]).not.toContain('usuario')
    expect(filas.length).toBeGreaterThan(1)
    for (const f of filas.slice(1)) expect(f).toHaveLength(COLUMNAS_IMPORTAR_DEPORTISTAS.length)
  })

  it('sus filas de ejemplo no tienen errores de formato', () => {
    const [cabecera, ...filas] = leerCSV(PLANTILLA_IMPORTAR_DEPORTISTAS.join('\r\n'))
    for (const f of filas) {
      const resultado = interpretarFilaDeportista((c) => f[cabecera.indexOf(c)] ?? '')
      expect(resultado.error).toBeNull()
    }
  })
})

import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  faltanDatosOrganizador,
  mismaConfiguracion,
  resumenConfiguracionOrganizador,
  textosDeConfiguracion,
  validarConfiguracionOrganizador,
} from '@/lib/temporadas/organizadoresTemporada'
import { camposConfiguracionDelAdaptador, escudoOrganizadorDelAdaptador } from '@/lib/competiciones/proveedores/construirAdaptador'
import type { CampoConfiguracionOrganizador } from '@/lib/competiciones/proveedores/CompetitionProvider'

const CAMPOS: CampoConfiguracionOrganizador[] = [
  { clave: 'clubId', etiqueta: 'Id del club', tipo: 'entero', obligatorio: true },
  { clave: 'gruposIds', etiqueta: 'Ids de grupo', tipo: 'listaEnteros', obligatorio: true },
  { clave: 'extra', etiqueta: 'Extra', tipo: 'entero', obligatorio: false },
]

describe('camposConfiguracionDelAdaptador (feature #750)', () => {
  it('cada adaptador declara sus campos; manual y csv ninguno', () => {
    expect(camposConfiguracionDelAdaptador('fmvb').map((c) => c.clave)).toEqual(['clubId'])
    expect(camposConfiguracionDelAdaptador('rfevb').map((c) => [c.clave, c.tipo])).toEqual([
      ['clubId', 'entero'],
      ['gruposIds', 'listaEnteros'],
    ])
    expect(camposConfiguracionDelAdaptador('manual')).toEqual([])
    expect(camposConfiguracionDelAdaptador('csv')).toEqual([])
    expect(camposConfiguracionDelAdaptador('inventado')).toEqual([])
  })
})

describe('escudoOrganizadorDelAdaptador (feature #762)', () => {
  it('FMVB y RFEVB declaran su logo, que existe en public/; manual y csv ninguno', () => {
    for (const adaptador of ['fmvb', 'rfevb']) {
      const escudo = escudoOrganizadorDelAdaptador(adaptador)
      expect(escudo).toBe(`/organizadores/${adaptador}.png`)
      expect(existsSync(path.join(process.cwd(), 'public', escudo!))).toBe(true)
    }
    expect(escudoOrganizadorDelAdaptador('manual')).toBeNull()
    expect(escudoOrganizadorDelAdaptador('csv')).toBeNull()
    expect(escudoOrganizadorDelAdaptador('inventado')).toBeNull()
  })
})

describe('validarConfiguracionOrganizador (feature #750)', () => {
  it('normaliza: recorta, separa la lista por comas sin vacíos ni repetidos y omite un opcional vacío', () => {
    const { errores, configuracion } = validarConfiguracionOrganizador(CAMPOS, { clubId: ' 21 ', gruposIds: '226, 87,,226 ', extra: '' })
    expect(errores).toEqual({})
    expect(configuracion).toEqual({ clubId: '21', gruposIds: ['226', '87'] })
  })

  it('exige los obligatorios y solo dígitos', () => {
    expect(validarConfiguracionOrganizador(CAMPOS, {}).errores).toEqual({
      clubId: 'Indica id del club.',
      gruposIds: 'Indica ids de grupo.',
    })
    expect(validarConfiguracionOrganizador(CAMPOS, { clubId: '2-1', gruposIds: '226, x', extra: '1.5' }).errores).toEqual({
      clubId: 'Solo números.',
      gruposIds: 'Solo números, separados por comas.',
      extra: 'Solo números.',
    })
  })

  it('ignora las claves que el adaptador no declara', () => {
    expect(validarConfiguracionOrganizador(CAMPOS, { clubId: '1', gruposIds: '2', otra: '3' }).configuracion).toEqual({
      clubId: '1',
      gruposIds: ['2'],
    })
  })
})

describe('utilidades de configuración (feature #750)', () => {
  it('textos, resumen y datos que faltan', () => {
    const configuracion = { clubId: '9371', gruposIds: ['226', '87'] }
    expect(textosDeConfiguracion(CAMPOS, configuracion)).toEqual({ clubId: '9371', gruposIds: '226, 87', extra: '' })
    expect(resumenConfiguracionOrganizador(CAMPOS, configuracion)).toBe('Id del club: 9371 · Ids de grupo: 226, 87')
    expect(faltanDatosOrganizador(CAMPOS, configuracion)).toBe(false)
    expect(faltanDatosOrganizador(CAMPOS, { clubId: '9371' })).toBe(true)
    expect(faltanDatosOrganizador([], {})).toBe(false)
  })

  it('mismaConfiguracion compara claves y valores sin importar el orden de las claves', () => {
    expect(mismaConfiguracion({ a: '1', b: ['2', '3'] }, { b: ['2', '3'], a: '1' })).toBe(true)
    expect(mismaConfiguracion({ a: '1' }, { a: '2' })).toBe(false)
    expect(mismaConfiguracion({ b: ['2', '3'] }, { b: ['3', '2'] })).toBe(false)
    expect(mismaConfiguracion({}, { a: '1' })).toBe(false)
    expect(mismaConfiguracion({}, {})).toBe(true)
  })
})

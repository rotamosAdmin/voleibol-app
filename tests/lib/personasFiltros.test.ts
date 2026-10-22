import { describe, it, expect } from 'vitest'
import {
  TODOS,
  coincideBusqueda,
  coincideBusquedaFamilia,
  estadoFiltro,
  etiquetaEstado,
  iniciales,
  opcionesDe,
  textoAsignaciones,
  usuarioIdDe,
  type Persona,
} from '@/app/admin/personas/personasFiltros'
import type { Deportista, Entrenador, Familia } from '@/lib/personas/listadoPersonas'

const ENTRENADOR: Entrenador = {
  id: 'u1',
  persona_id: 'p1',
  nombre: 'Marta Ruiz',
  telefono: null,
  email_contacto: null,
  direccion: null,
  email: 'marta@club.es',
  username: 'marta',
  activo: true,
  ultimo_login_en: null,
  fecha_baja: null,
  equipos: [],
  temporadas: [],
  incidencias: 0,
}

const DEPORTISTA: Deportista = {
  id: 'p2',
  usuario_id: 'u2',
  nombre: 'Lucía Gómez',
  telefono: null,
  email_contacto: null,
  direccion: null,
  email: null,
  username: null,
  activo: true,
  ultimo_login_en: null,
  fecha_baja: null,
  equipos: [],
  categorias: [],
  temporadas: [],
}

const FAMILIA: Familia = {
  id: 'f1',
  nombre: 'Familia Gómez Pérez',
  activo: true,
  tutores: [{ nombre: 'Ana Pérez', telefono: null, email: 'ana@correo.es', username: 'anap', esContactoPrincipal: true }],
  contactoPrincipal: null,
  hijos: ['Lucía'],
  equipos: [],
  temporadas: [],
}

describe('usuarioIdDe', () => {
  it('en un entrenador es su propio id (ya es el de la cuenta)', () => {
    expect(usuarioIdDe(ENTRENADOR)).toBe('u1')
  })

  it('en un deportista es su usuario_id, que puede ser null sin cuenta', () => {
    expect(usuarioIdDe(DEPORTISTA)).toBe('u2')
    expect(usuarioIdDe({ ...DEPORTISTA, usuario_id: null })).toBeNull()
  })
})

describe('etiquetaEstado y estadoFiltro', () => {
  it('una persona activa con cuenta está Activa', () => {
    expect(etiquetaEstado(ENTRENADOR)).toEqual({ label: 'Activo', tono: 'exito' })
    expect(estadoFiltro(ENTRENADOR)).toBe('activo')
  })

  it('una inactiva está Inactiva', () => {
    const inactivo: Persona = { ...ENTRENADOR, activo: false }
    expect(etiquetaEstado(inactivo)).toEqual({ label: 'Inactivo', tono: 'neutral' })
    expect(estadoFiltro(inactivo)).toBe('inactivo')
  })

  it('un deportista sin cuenta sale como «Sin cuenta»', () => {
    expect(etiquetaEstado({ ...DEPORTISTA, usuario_id: null })).toEqual({ label: 'Sin cuenta', tono: 'neutral' })
  })

  it('la baja prevalece sobre todo lo demás, también sobre «Sin cuenta»', () => {
    const baja = { ...DEPORTISTA, usuario_id: null, fecha_baja: '2026-01-01' }
    expect(etiquetaEstado(baja)).toEqual({ label: 'De baja', tono: 'neutral' })
    expect(estadoFiltro({ ...ENTRENADOR, fecha_baja: '2026-01-01' })).toBe('baja')
  })
})

describe('coincideBusqueda', () => {
  it('una búsqueda vacía o de espacios coincide con todo', () => {
    expect(coincideBusqueda('Marta', null, null, '')).toBe(true)
    expect(coincideBusqueda('Marta', null, null, '   ')).toBe(true)
  })

  it('busca por nombre, email o username sin distinguir mayúsculas', () => {
    expect(coincideBusqueda('Marta Ruiz', null, null, 'RUIZ')).toBe(true)
    expect(coincideBusqueda('Marta', 'marta@club.es', null, 'club.es')).toBe(true)
    expect(coincideBusqueda('Marta', null, 'mruiz', 'MRUIZ')).toBe(true)
  })

  it('no coincide si no aparece en ninguno, aunque email y username sean null', () => {
    expect(coincideBusqueda('Marta', null, null, 'pedro')).toBe(false)
  })
})

describe('coincideBusquedaFamilia', () => {
  it('busca por nombre de la familia, hijos y datos de los tutores', () => {
    expect(coincideBusquedaFamilia(FAMILIA, 'gómez')).toBe(true)
    expect(coincideBusquedaFamilia(FAMILIA, 'lucía')).toBe(true)
    expect(coincideBusquedaFamilia(FAMILIA, 'ana pérez')).toBe(true)
    expect(coincideBusquedaFamilia(FAMILIA, 'ana@correo')).toBe(true)
    expect(coincideBusquedaFamilia(FAMILIA, 'anap')).toBe(true)
  })

  it('una búsqueda vacía coincide y una ajena no', () => {
    expect(coincideBusquedaFamilia(FAMILIA, '')).toBe(true)
    expect(coincideBusquedaFamilia(FAMILIA, 'martínez')).toBe(false)
  })
})

describe('opcionesDe', () => {
  it('antepone «todos», quita nulos y repetidos y ordena', () => {
    expect(opcionesDe(['B', null, 'A', 'B'], 'Todos')).toEqual([
      { value: TODOS, label: 'Todos' },
      { value: 'A', label: 'A' },
      { value: 'B', label: 'B' },
    ])
  })

  it('sin valores solo queda «todos»', () => {
    expect(opcionesDe([], 'Todas')).toEqual([{ value: TODOS, label: 'Todas' }])
  })
})

describe('iniciales y textoAsignaciones', () => {
  it('iniciales toma las dos primeras palabras en mayúsculas', () => {
    expect(iniciales('marta ruiz gómez')).toBe('MR')
    expect(iniciales('Lucía')).toBe('L')
  })

  it('textoAsignaciones usa el singular solo para 1', () => {
    expect(textoAsignaciones(1)).toBe('1 asignación')
    expect(textoAsignaciones(0)).toBe('0 asignaciones')
    expect(textoAsignaciones(3)).toBe('3 asignaciones')
  })
})

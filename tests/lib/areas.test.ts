import { describe, it, expect } from 'vitest'
import { areasDe, redireccionArea } from '@/lib/auth/areas'
import type { IdentidadUsuario, Rol } from '@/lib/auth/roles'

function identidad(...roles: Rol[]): IdentidadUsuario {
  return { usuarioId: 'u', personaId: 'p', nombre: 'N', nombrePila: 'N', primerApellido: 'A', email: null, username: null, roles }
}

describe('areasDe (feature #613)', () => {
  it('devuelve las áreas de todos sus roles, en el orden del selector', () => {
    expect(areasDe(identidad('tutor', 'entrenador'))).toEqual(['entrenador', 'familia'])
    expect(areasDe(identidad('tutor', 'deportista', 'entrenador'))).toEqual(['entrenador', 'deportista', 'familia'])
    expect(areasDe(identidad('tutor'))).toEqual(['familia'])
  })

  it('los roles de Administración y el árbitro no tienen área en el selector', () => {
    expect(areasDe(identidad('secretaria', 'arbitro'))).toEqual([])
    expect(areasDe(null)).toEqual([])
  })
})

describe('redireccionArea (feature #613)', () => {
  it('deja entrar a quien tiene el área aunque tenga otras', () => {
    expect(redireccionArea('familia')(identidad('entrenador', 'tutor'))).toBeNull()
    expect(redireccionArea('deportista')(identidad('entrenador', 'deportista'))).toBeNull()
    expect(redireccionArea('entrenador')(identidad('entrenador', 'tutor'))).toBeNull()
  })

  it('a quien no tiene el área lo manda a / (su área por rutaInicial)', () => {
    expect(redireccionArea('entrenador')(identidad('tutor'))).toBe('/')
    expect(redireccionArea('familia')(identidad('entrenador'))).toBe('/')
    expect(redireccionArea('familia')(null)).toBe('/')
  })

  it('quien gestiona lo deportivo sigue yendo a /admin', () => {
    expect(redireccionArea('familia')(identidad('admin', 'tutor'))).toBe('/admin')
    expect(redireccionArea('entrenador')(identidad('director_tecnico', 'entrenador'))).toBe('/admin')
  })
})

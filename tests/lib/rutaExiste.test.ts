import { describe, it, expect } from 'vitest'
import { rutaExiste } from '@/lib/rutaExiste'

// Issue #371: rutaExiste() recorre app/ en vez de mantener una lista
// paralela, así que estos tests comprueban contra la estructura real del
// repo (no fixtures aparte) — si algún día se borra app/admin/equipos/,
// habrá que actualizar este test igual que cualquier otro que dependa de
// una ruta concreta.

describe('rutaExiste', () => {
  it('la raíz existe', () => {
    expect(rutaExiste('/')).toBe(true)
  })

  it('una ruta estática existente', () => {
    expect(rutaExiste('/admin/personas')).toBe(true)
  })

  it('tolera la barra final', () => {
    expect(rutaExiste('/admin/personas/')).toBe(true)
  })

  it('una ruta que no existe en absoluto', () => {
    expect(rutaExiste('/esto-no-existe-nunca')).toBe(false)
  })

  it('una subruta inventada bajo una ruta estática real', () => {
    expect(rutaExiste('/admin/personas/esto-no-existe')).toBe(false)
  })

  it('un segmento dinámico [id] acepta cualquier valor', () => {
    expect(rutaExiste('/admin/equipos/cualquier-id-inventado')).toBe(true)
  })

  it('una ruta API existente', () => {
    expect(rutaExiste('/api/familias')).toBe(true)
  })

  it('una ruta API con segmento dinámico anidado', () => {
    expect(rutaExiste('/api/familias/abc123/tutores')).toBe(true)
  })

  it('una ruta API que no existe', () => {
    expect(rutaExiste('/api/esto-no-existe')).toBe(false)
  })
})

import { describe, it, expect } from 'vitest'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsoAlmacenamiento } from '@/lib/compliance/usoAlmacenamiento'
import { idDeUsuarioDePrueba } from '../setup/seedUsuarios'

// Techdebt #914: uso del almacenamiento de Ajustes › Administración. Solo
// lee: no deja filas.

describe('uso_almacenamiento()', () => {
  it('al admin le da el tamaño de la base y sus tablas más grandes, de mayor a menor', async () => {
    const uso = await conTransaccion((client) => obtenerUsoAlmacenamiento(client), await idDeUsuarioDePrueba('admin'))

    expect(uso.baseBytes).toBeGreaterThan(0)
    expect(uso.tablas.length).toBeGreaterThan(0)
    expect(uso.tablas.length).toBeLessThanOrEqual(8)
    const tamanos = uso.tablas.map((t) => t.bytes)
    expect(tamanos).toEqual([...tamanos].sort((a, b) => b - a))
    // En CI no hay esquema `storage`; en local, una lista (vacía o no).
    expect(uso.buckets === null || Array.isArray(uso.buckets)).toBe(true)
  })

  it('a otro rol se lo niega', async () => {
    await expect(
      conTransaccion((client) => obtenerUsoAlmacenamiento(client), await idDeUsuarioDePrueba('secretaria'))
    ).rejects.toThrow('Solo el administrador consulta el uso del almacenamiento')
  })
})

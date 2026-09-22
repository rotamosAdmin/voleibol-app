import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { registrarPaginaHuerfana } from '@/lib/operaciones/registrarPaginaHuerfana'
import { accionComo } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Feature #310: app/not-found.tsx dispara esto al montar. Sin sesión (visita
// anónima) y con sesión (visita autenticada) son los dos escenarios reales.
describe('registrarPaginaHuerfana', () => {
  it('sin sesión, registra una alerta con la ruta y sin nombre de visitante', async () => {
    const ruta = `/ruta-inventada-${randomUUID()}`

    await almacenCookiePeticion.run('', () => registrarPaginaHuerfana(ruta))

    const { data } = await admin
      .from('operaciones')
      .select('id, tipo, estado, area_responsable, descripcion, creador_id')
      .eq('descripcion', `Página no encontrada: ${ruta}`)
      .single()
    if (data) limpieza.operacion(data.id as string)

    expect(data?.tipo).toBe('alerta')
    expect(data?.estado).toBe('abierta')
    expect(data?.area_responsable).toBe('Administración')
    expect(data?.creador_id).toBeNull()
  })

  it('con sesión, la descripción incluye el nombre de quien la visitó', async () => {
    const ruta = `/ruta-inventada-${randomUUID()}`

    await accionComo('entrenadorPrincipal', () => registrarPaginaHuerfana(ruta))

    const { data } = await admin
      .from('operaciones')
      .select('id, tipo, descripcion, creador_id')
      .like('descripcion', `Página no encontrada: ${ruta}%`)
      .single()
    if (data) limpieza.operacion(data.id as string)

    expect(data?.tipo).toBe('alerta')
    expect(data?.descripcion).toContain('visitada por')
    // La alerta la genera el sistema, no la persona logueada — igual que el
    // resto de alertas (issue #336): sin creador_id aunque hubiera sesión.
    expect(data?.creador_id).toBeNull()
  })

  it('cada visita crea su propia fila, sin deduplicar', async () => {
    const ruta = `/ruta-inventada-${randomUUID()}`

    await almacenCookiePeticion.run('', () => registrarPaginaHuerfana(ruta))
    await almacenCookiePeticion.run('', () => registrarPaginaHuerfana(ruta))

    const { data } = await admin
      .from('operaciones')
      .select('id')
      .eq('descripcion', `Página no encontrada: ${ruta}`)
    for (const fila of data ?? []) limpieza.operacion(fila.id as string)

    expect(data).toHaveLength(2)
  })
})

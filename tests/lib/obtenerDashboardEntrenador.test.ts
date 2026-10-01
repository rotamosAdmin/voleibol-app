import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerDashboardEntrenador } from '@/lib/entrenador/obtenerDashboardEntrenador'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEntrenadorDePrueba(): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`entrenador-${randomUUID()}@test.local`, { rol: 'entrenador' })
  limpieza.usuario(usuarioId)
  return usuarioId
}

describe('obtenerDashboardEntrenador', () => {
  it('sin equipos, devuelve el bundle vacío sin fallar', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()

    const dashboard = await obtenerDashboardEntrenador(entrenadorId)

    expect(dashboard.equipos).toEqual([])
    expect(dashboard.eventosHoy.sesiones).toEqual([])
    expect(dashboard.eventosHoy.partidosHoy).toEqual([])
    expect(dashboard.eventosHoy.sesionesComoSegundo).toEqual([])
    expect(dashboard.resumenAsistencia).toEqual({ confirmadas: 0, noAsisten: 0, pendientes: 0, eventos: [] })
    expect(dashboard.clasificaciones).toEqual([])
    expect(dashboard.resultados).toEqual([])
    expect(dashboard.proximosPartidos).toEqual([])
    expect(dashboard.miSemana.dias).toHaveLength(7)
    expect(dashboard.miSemana.dias.every((d) => d.eventos.length === 0)).toBe(true)
  })

  it('incluye el equipo del entrenador en el bundle', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = randomUUID()
    await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}`, entrenador_principal_id: entrenadorId })
    limpieza.equipo(equipoId)

    const dashboard = await obtenerDashboardEntrenador(entrenadorId)

    expect(dashboard.equipos.map((e) => e.id)).toEqual([equipoId])
  })
})

import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerEquiposActivos } from '@/lib/resumen/obtenerEquiposActivos'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data } = await admin.from('usuarios').select('id').eq('email', email).single()
  return data!.id as string
}

describe('obtenerEquiposActivos', () => {
  it('sin usuarioId, no consulta nada y devuelve 0', async () => {
    const { total, temporadaActivaId, error } = await obtenerEquiposActivos(undefined)
    expect(total).toBe(0)
    expect(temporadaActivaId).toBeNull()
    expect(error).toBeNull()
  })

  it('un entrenador (no admin) no puede consultarlo', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const { total, temporadaActivaId, error } = await obtenerEquiposActivos(idPrincipal)
    expect(total).toBe(0)
    expect(temporadaActivaId).toBeNull()
    expect(error).toBeTruthy()
  })

  it('devuelve el id de la temporada activa (issue #385, "Ver todos" de Próximos partidos)', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')

    const { temporadaActivaId, error } = await obtenerEquiposActivos(idAdmin)

    expect(error).toBeNull()
    expect(temporadaActivaId).toBeTruthy()
    const { data: temporada } = await admin.from('temporadas').select('id').eq('activa', true).single()
    expect(temporadaActivaId).toBe(temporada!.id)
  })

  it('cuenta los equipos de la temporada activa e ignora los de otra temporada', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')

    const { total: totalAntes } = await obtenerEquiposActivos(idAdmin)

    const idEquipoActivo = randomUUID()
    await admin.from('equipos').insert({ id: idEquipoActivo, nombre: `Equipo de prueba ${idEquipoActivo}` })
    limpieza.equipo(idEquipoActivo)

    const idTemporadaInactiva = randomUUID()
    await admin.from('temporadas').insert({
      id: idTemporadaInactiva,
      nombre: `Temporada de prueba ${idTemporadaInactiva}`,
      fecha_inicio: '2000-09-01',
      fecha_fin: '2001-06-30',
      activa: false,
    })
    limpieza.temporada(idTemporadaInactiva)
    const idEquipoInactivo = randomUUID()
    await admin.from('equipos').insert({ id: idEquipoInactivo, nombre: `Equipo inactivo ${idEquipoInactivo}`, temporada_id: idTemporadaInactiva })
    limpieza.equipo(idEquipoInactivo)

    const { total, error } = await obtenerEquiposActivos(idAdmin)

    expect(error).toBeNull()
    expect(total).toBe(totalAntes + 1)
  })
})

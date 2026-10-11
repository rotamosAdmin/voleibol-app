import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerOpcionesGestionPartidos } from '@/lib/partidos/obtenerOpcionesGestionPartidos'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #755: opciones de «Nuevo partido» y «Gestionar partido» del
// módulo Partidos de Administración.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data } = await admin.from('usuarios').select('id').eq('email', email).single()
  return data!.id as string
}

async function crearEquipoDePrueba(datos: Record<string, unknown> = {}): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}`, ...datos })
  limpieza.equipo(id)
  return id
}

describe('obtenerOpcionesGestionPartidos', () => {
  it('sin usuarioId, sin opciones', async () => {
    expect(await obtenerOpcionesGestionPartidos(null)).toEqual({ equipos: [], entrenadores: [], pabellones: [] })
  })

  it('un entrenador no las recibe', async () => {
    const idEntrenador = await idPerfilPorEmail('principal@test.local')
    expect(await obtenerOpcionesGestionPartidos(idEntrenador)).toEqual({ equipos: [], entrenadores: [], pabellones: [] })
  })

  it('el director técnico sí (gestionarDeportivo)', async () => {
    const idDirector = await idPerfilPorEmail('director-tecnico@test.local')
    const { pabellones } = await obtenerOpcionesGestionPartidos(idDirector)
    expect(pabellones.length).toBeGreaterThan(0)
  })

  it('equipos de la temporada activa con su entrenador principal, y no los de otra temporada', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const equipoActivo = await crearEquipoDePrueba({ entrenador_principal_id: idPrincipal })

    const idTemporadaInactiva = randomUUID()
    await admin.from('temporadas').insert({
      id: idTemporadaInactiva,
      nombre: `Temporada de prueba ${idTemporadaInactiva}`,
      fecha_inicio: '2000-09-01',
      fecha_fin: '2001-06-30',
      activa: false,
    })
    limpieza.temporada(idTemporadaInactiva)
    const equipoInactivo = await crearEquipoDePrueba({ temporada_id: idTemporadaInactiva })

    const { equipos, entrenadores, pabellones } = await obtenerOpcionesGestionPartidos(idAdmin)

    expect(equipos).toContainEqual({ id: equipoActivo, nombre: `Equipo de prueba ${equipoActivo}`, entrenadorPrincipalId: idPrincipal })
    expect(equipos.some((e) => e.id === equipoInactivo)).toBe(false)
    expect(entrenadores.some((e) => e.id === idPrincipal)).toBe(true)
    for (const pabellon of pabellones) {
      for (const cancha of pabellon.canchas) expect(Object.keys(cancha).sort()).toEqual(['id', 'nombre'])
    }
  })
})

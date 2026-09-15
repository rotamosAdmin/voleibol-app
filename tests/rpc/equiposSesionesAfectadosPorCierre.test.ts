import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Issue #258 (Fase 2 del análisis #239): la función que calcula, para un
// cierre de pabellón o de cancha, qué equipos se quedan sin dónde entrenar.

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) {
    throw new Error(`No se encontró el perfil de prueba "${usuario}" (${email}): ${error?.message}`)
  }
  return data.id as string
}

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearPabellonConCanchas(n: number): Promise<{ pabellonId: string; canchaIds: string[] }> {
  const pabellonId = randomUUID()
  const { error } = await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  if (error) throw error
  limpieza.pabellon(pabellonId)

  const canchaIds: string[] = []
  for (let i = 0; i < n; i++) {
    const canchaId = randomUUID()
    const { error: errorCancha } = await admin
      .from('canchas')
      .insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha ${i} ${canchaId}` })
    if (errorCancha) throw errorCancha
    canchaIds.push(canchaId)
  }
  return { pabellonId, canchaIds }
}

async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  if (error) throw error
  return limpieza.equipo(id)
}

describe('equipos_sesiones_afectados_por_cierre', () => {
  it('para un cierre de pabellón, devuelve los equipos con horario planificado vigente y las sesiones puntuales futuras de todas sus canchas', async () => {
    const adminId = await idDe('admin')
    const { pabellonId, canchaIds } = await crearPabellonConCanchas(2)
    const [canchaA, canchaB] = canchaIds
    const equipoPlanificado = await crearEquipoDePrueba()
    const equipoPuntual = await crearEquipoDePrueba()

    const { error: errorHorario } = await admin
      .from('horarios_planificados')
      .insert({ equipo_id: equipoPlanificado, cancha_id: canchaA, dia_semana: 1, hora_inicio: '18:00' })
    if (errorHorario) throw errorHorario

    const inicioFuturo = new Date(Date.now() + 60 * 60_000).toISOString()
    const { error: errorSesion } = await admin.from('sesiones').insert({
      equipo_id: equipoPuntual,
      cancha_id: canchaB,
      fecha_hora: inicioFuturo,
      duracion_minutos: 90,
      estado: 'pendiente',
    })
    if (errorSesion) throw errorSesion

    const { data, error } = await ejecutarComo(adminId, async (client) => {
      const { rows } = await client.query('select * from equipos_sesiones_afectados_por_cierre($1, null)', [pabellonId])
      return rows
    })

    expect(error).toBeNull()
    expect(data?.some((f: any) => f.equipo_id === equipoPlanificado && f.origen === 'planificado')).toBe(true)
    expect(data?.some((f: any) => f.equipo_id === equipoPuntual && f.origen === 'puntual')).toBe(true)
  })

  it('un cierre de una cancha concreta no incluye equipos de otras canchas del mismo pabellón', async () => {
    const adminId = await idDe('admin')
    const { canchaIds } = await crearPabellonConCanchas(2)
    const [canchaA, canchaB] = canchaIds
    const equipoOtraCancha = await crearEquipoDePrueba()

    const { error } = await admin
      .from('horarios_planificados')
      .insert({ equipo_id: equipoOtraCancha, cancha_id: canchaB, dia_semana: 1, hora_inicio: '18:00' })
    if (error) throw error

    const { data, error: errorRpc } = await ejecutarComo(adminId, async (client) => {
      const { rows } = await client.query('select * from equipos_sesiones_afectados_por_cierre(null, $1)', [canchaA])
      return rows
    })

    expect(errorRpc).toBeNull()
    expect(data).toEqual([])
  })

  it('no incluye sesiones canceladas, finalizadas ni pasadas', async () => {
    const adminId = await idDe('admin')
    const { pabellonId, canchaIds } = await crearPabellonConCanchas(1)
    const [canchaA] = canchaIds
    const equipoCancelado = await crearEquipoDePrueba()
    const equipoPasado = await crearEquipoDePrueba()

    const futuro = new Date(Date.now() + 60 * 60_000).toISOString()
    const pasado = new Date(Date.now() - 60 * 60_000).toISOString()

    const { error: errorCancelada } = await admin.from('sesiones').insert({
      equipo_id: equipoCancelado,
      cancha_id: canchaA,
      fecha_hora: futuro,
      duracion_minutos: 90,
      estado: 'cancelada',
    })
    if (errorCancelada) throw errorCancelada

    const { error: errorPasada } = await admin.from('sesiones').insert({
      equipo_id: equipoPasado,
      cancha_id: canchaA,
      fecha_hora: pasado,
      duracion_minutos: 90,
      estado: 'finalizada',
    })
    if (errorPasada) throw errorPasada

    const { data, error: errorRpc } = await ejecutarComo(adminId, async (client) => {
      const { rows } = await client.query('select * from equipos_sesiones_afectados_por_cierre($1, null)', [pabellonId])
      return rows
    })

    expect(errorRpc).toBeNull()
    expect(data).toEqual([])
  })

  it('un entrenador (no admin) no puede consultarlo', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const { pabellonId } = await crearPabellonConCanchas(1)

    const { data, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query('select * from equipos_sesiones_afectados_por_cierre($1, null)', [pabellonId])
      return rows
    })

    expect(data).toBeNull()
    expect(error?.message).toMatch(/administrador/i)
  })
})

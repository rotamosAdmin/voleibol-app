import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { admin } from '../setup/seedUsuarios'
import { clienteComo } from '../setup/clienteComo'

// --- Ayudas locales a este fichero -----------------------------------
// (Se repiten, con pequeñas variaciones, en los otros tests de tests/rpc/
// a propósito: cada fichero es autocontenido, como pide la historia.)

/** Pabellón + cancha nuevos, con IDs aleatorios. Este fichero prueba
 *  solapamientos de horario, así que cada test necesita su propia cancha
 *  "limpia" para no chocar con sesiones de otros tests de esta misma
 *  ejecución. */
async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()

  const { error: errorPabellon } = await admin
    .from('pabellones')
    .insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  if (errorPabellon) throw errorPabellon

  const { error: errorCancha } = await admin
    .from('canchas')
    .insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  if (errorCancha) throw errorCancha

  return canchaId
}

/** Equipo de prueba con nombre único (la tabla tiene UNIQUE(nombre)). */
async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  if (error) throw error
  return id
}

/** Nombre de un equipo, para comprobar el equipo_nombre que devuelve la RPC. */
async function nombreDeEquipo(equipoId: string): Promise<string> {
  const { data, error } = await admin.from('equipos').select('nombre').eq('id', equipoId).single()
  if (error || !data) throw new Error(`No se encontró el equipo ${equipoId}: ${error?.message}`)
  return data.nombre as string
}

// --- Tests -------------------------------------------------------------

describe('comprobar_conflicto_horario', () => {
  it('devuelve las sesiones que solapan en esa cancha y franja horaria', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const nombreEquipo = await nombreDeEquipo(equipoId)

    const { data: sesion } = await admin
      .from('sesiones')
      .insert({
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: '2026-06-15T10:00:00.000Z',
        duracion_minutos: 90,
        estado: 'pendiente',
      })
      .select('id')
      .single()

    const cliente = await clienteComo('entrenadorPrincipal')
    const { data, error } = await cliente.rpc('comprobar_conflicto_horario', {
      p_cancha_id: canchaId,
      p_fecha_hora: '2026-06-15T10:30:00.000Z', // se solapa
      p_duracion_minutos: 90,
    })

    expect(error).toBeNull()
    const fila = data?.find((f: any) => f.sesion_id === sesion!.id)
    expect(fila).toBeDefined()
    expect(fila?.equipo_nombre).toBe(nombreEquipo)
  })

  it('no cuenta las sesiones canceladas como conflicto', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()

    const { data: sesion } = await admin
      .from('sesiones')
      .insert({
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: '2026-06-15T10:00:00.000Z',
        duracion_minutos: 90,
        estado: 'cancelada',
      })
      .select('id')
      .single()

    const cliente = await clienteComo('entrenadorPrincipal')
    const { data, error } = await cliente.rpc('comprobar_conflicto_horario', {
      p_cancha_id: canchaId,
      p_fecha_hora: '2026-06-15T10:30:00.000Z',
      p_duracion_minutos: 90,
    })

    expect(error).toBeNull()
    expect(data?.some((f: any) => f.sesion_id === sesion!.id)).toBe(false)
  })

  it('hora_texto está en horario de Madrid, no en UTC (regresión del desfase de 2h en verano)', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()

    // 2026-07-15T17:00:00Z equivale a las 19:00 en Madrid (horario de
    // verano, UTC+2). Si el bug reapareciera, hora_texto volvería a dar "17:00".
    await admin.from('sesiones').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      fecha_hora: '2026-07-15T17:00:00.000Z',
      duracion_minutos: 90,
      estado: 'pendiente',
    })

    const cliente = await clienteComo('entrenadorPrincipal')
    const { data, error } = await cliente.rpc('comprobar_conflicto_horario', {
      p_cancha_id: canchaId,
      p_fecha_hora: '2026-07-15T17:00:00.000Z',
      p_duracion_minutos: 90,
    })

    expect(error).toBeNull()
    expect(data?.[0]?.hora_texto).toBe('19:00')
  })
})

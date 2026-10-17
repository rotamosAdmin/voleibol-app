import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { admin } from '../setup/seedUsuarios'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { asignarPabellonPartidoSincronizado, guardarOcupacionEvento, guardarOcupacionManual } from '@/lib/partidos/ocupacionPartido'

// Feature #841: un partido local del club ocupa cancha — una, varias o el
// pabellón completo — y comprobar_conflicto_horario() lo tiene en cuenta.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearPabellon(canchas = 2): Promise<{ pabellonId: string; canchaIds: string[] }> {
  const pabellonId = randomUUID()
  const { error } = await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}`, direccion: `Calle ${pabellonId}` })
  if (error) throw error
  limpieza.pabellon(pabellonId)
  const canchaIds: string[] = []
  for (let i = 1; i <= canchas; i++) {
    const id = randomUUID()
    const { error: errorCancha } = await admin.from('canchas').insert({ id, pabellon_id: pabellonId, nombre: `Cancha ${i}` })
    if (errorCancha) throw errorCancha
    canchaIds.push(id)
  }
  return { pabellonId, canchaIds }
}

async function crearEquipo(): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  if (error) throw error
  return limpieza.equipo(id)
}

async function crearPartido(
  equipoId: string,
  opciones: { esLocal?: boolean; lugar?: string | null; fechaHora?: string } = {}
): Promise<{ partidoId: string; eventoId: string }> {
  const { data: evento, error } = await admin
    .from('eventos')
    .insert({ tipo: 'partido', equipo_id: equipoId, fecha_hora: opciones.fechaHora ?? '2031-03-15T10:00:00.000Z' })
    .select('id')
    .single()
  if (error || !evento) throw error ?? new Error('Sin evento')
  const { data: partido, error: errorPartido } = await admin
    .from('partidos')
    .insert({
      evento_id: evento.id,
      rival: `Rival ${randomUUID()}`,
      es_local: opciones.esLocal ?? true,
      lugar: opciones.lugar ?? null,
      origen: 'sincronizado',
      estado: 'confirmado',
    })
    .select('id')
    .single()
  if (errorPartido || !partido) throw errorPartido ?? new Error('Sin partido')
  return { partidoId: partido.id, eventoId: evento.id }
}

async function ocupadas(eventoId: string): Promise<string[]> {
  const { rows } = await conTransaccionPropietario((client) => client.query<{ id: string }>('select canchas_ocupadas_evento($1) as id', [eventoId]))
  return rows.map((r) => r.id).sort()
}

async function conflictos(canchaId: string, fechaHora: string): Promise<{ motivo: string; equipo_nombre: string }[]> {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<{ motivo: string; equipo_nombre: string }>('select motivo, equipo_nombre from comprobar_conflicto_horario($1, $2, 90)', [canchaId, fechaHora])
  )
  return rows
}

describe('guardarOcupacionEvento / evento_ocupa_cancha', () => {
  it('pabellón completo: ocupa todas las canchas del pabellón y ninguna de otro', async () => {
    const { pabellonId, canchaIds } = await crearPabellon(3)
    const ajeno = await crearPabellon(1)
    const { eventoId } = await crearPartido(await crearEquipo())

    await conTransaccionPropietario((client) => guardarOcupacionEvento(client, eventoId, { pabellonId, canchaIds: null }))

    expect(await ocupadas(eventoId)).toEqual([...canchaIds].sort())
    expect(await ocupadas(eventoId)).not.toContain(ajeno.canchaIds[0])
  })

  it('una sola cancha: eventos.cancha_id, como siempre', async () => {
    const { pabellonId, canchaIds } = await crearPabellon(2)
    const { eventoId } = await crearPartido(await crearEquipo())

    await conTransaccionPropietario((client) => guardarOcupacionEvento(client, eventoId, { pabellonId, canchaIds: [canchaIds[1]] }))

    const { data } = await admin.from('eventos').select('cancha_id, pabellon_id').eq('id', eventoId).single()
    expect(data).toEqual({ cancha_id: canchaIds[1], pabellon_id: null })
    expect(await ocupadas(eventoId)).toEqual([canchaIds[1]])
  })

  it('varias canchas: solo esas, con filas en evento_canchas', async () => {
    const { pabellonId, canchaIds } = await crearPabellon(3)
    const { eventoId } = await crearPartido(await crearEquipo())

    await conTransaccionPropietario((client) => guardarOcupacionEvento(client, eventoId, { pabellonId, canchaIds: [canchaIds[0], canchaIds[2]] }))

    expect(await ocupadas(eventoId)).toEqual([canchaIds[0], canchaIds[2]].sort())
    const { data } = await admin.from('evento_canchas').select('cancha_id').eq('evento_id', eventoId)
    expect(data?.length).toBe(2)
  })

  it('volver a pabellón completo borra las canchas concretas; visitante no ocupa nada', async () => {
    const { pabellonId, canchaIds } = await crearPabellon(2)
    const { eventoId } = await crearPartido(await crearEquipo())

    await conTransaccionPropietario((client) => guardarOcupacionEvento(client, eventoId, { pabellonId, canchaIds }))
    await conTransaccionPropietario((client) => guardarOcupacionEvento(client, eventoId, { pabellonId, canchaIds: null }))
    const { data } = await admin.from('evento_canchas').select('cancha_id').eq('evento_id', eventoId)
    expect(data).toEqual([])
    expect(await ocupadas(eventoId)).toEqual([...canchaIds].sort())

    await conTransaccionPropietario((client) => guardarOcupacionEvento(client, eventoId, null))
    expect(await ocupadas(eventoId)).toEqual([])
  })

  it('rechaza una cancha que no es del pabellón', async () => {
    const { pabellonId } = await crearPabellon(1)
    const ajeno = await crearPabellon(1)
    const { eventoId } = await crearPartido(await crearEquipo())

    await expect(
      conTransaccionPropietario((client) => guardarOcupacionEvento(client, eventoId, { pabellonId, canchaIds: [ajeno.canchaIds[0]] }))
    ).rejects.toThrow(/no son del pabell/i)
  })
})

describe('comprobar_conflicto_horario con partidos que ocupan el pabellón', () => {
  it('un partido de pabellón completo choca en cualquiera de sus canchas', async () => {
    const { pabellonId, canchaIds } = await crearPabellon(2)
    const { eventoId } = await crearPartido(await crearEquipo())
    await conTransaccionPropietario((client) => guardarOcupacionEvento(client, eventoId, { pabellonId, canchaIds: null }))

    for (const canchaId of canchaIds) {
      const filas = await conflictos(canchaId, '2031-03-15T10:30:00.000Z')
      expect(filas.some((f) => f.motivo === 'cancha')).toBe(true)
    }
  })

  it('un partido en solo una cancha deja libre la otra', async () => {
    const { pabellonId, canchaIds } = await crearPabellon(2)
    const { eventoId } = await crearPartido(await crearEquipo())
    await conTransaccionPropietario((client) => guardarOcupacionEvento(client, eventoId, { pabellonId, canchaIds: [canchaIds[0]] }))

    expect((await conflictos(canchaIds[0], '2031-03-15T10:30:00.000Z')).some((f) => f.motivo === 'cancha')).toBe(true)
    expect(await conflictos(canchaIds[1], '2031-03-15T10:30:00.000Z')).toEqual([])
  })

  it('un partido de visitante no ocupa nada del club', async () => {
    const { canchaIds } = await crearPabellon(1)
    await crearPartido(await crearEquipo(), { esLocal: false, lugar: 'Pabellón rival' })

    expect(await conflictos(canchaIds[0], '2031-03-15T10:30:00.000Z')).toEqual([])
  })
})

describe('asignarPabellonPartidoSincronizado', () => {
  it('un local cuyo lugar casa con un pabellón del club lo ocupa completo; sin casar, nada', async () => {
    const { pabellonId, canchaIds } = await crearPabellon(2)
    const lugarCasado = `Otro nombre, Calle ${pabellonId}`
    const casado = await crearPartido(await crearEquipo(), { lugar: lugarCasado })
    const sinCasar = await crearPartido(await crearEquipo(), { lugar: 'Pabellón desconocido, Calle Inventada 99' })
    const pabellones = [{ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}`, direccion: `Calle ${pabellonId}` }]

    await conTransaccionPropietario(async (client) => {
      await asignarPabellonPartidoSincronizado(client, casado.partidoId, true, lugarCasado, pabellones)
      await asignarPabellonPartidoSincronizado(client, sinCasar.partidoId, true, 'Pabellón desconocido, Calle Inventada 99', pabellones)
    })

    expect(await ocupadas(casado.eventoId)).toEqual([...canchaIds].sort())
    expect(await ocupadas(sinCasar.eventoId)).toEqual([])
  })

  it('una nueva sincronización no pisa la elección manual; pasar a visitante quita la ocupación', async () => {
    const { pabellonId, canchaIds } = await crearPabellon(2)
    const lugar = `Pabellón de prueba ${pabellonId}`
    const pabellones = [{ id: pabellonId, nombre: lugar, direccion: null }]
    const { partidoId, eventoId } = await crearPartido(await crearEquipo(), { lugar })

    await conTransaccionPropietario(async (client) => {
      await guardarOcupacionManual(client, partidoId, eventoId, { pabellonId, canchaIds: [canchaIds[0]] })
      await asignarPabellonPartidoSincronizado(client, partidoId, true, lugar, pabellones)
    })
    expect(await ocupadas(eventoId)).toEqual([canchaIds[0]])

    const otro = await crearPartido(await crearEquipo(), { lugar })
    await conTransaccionPropietario(async (client) => {
      await asignarPabellonPartidoSincronizado(client, otro.partidoId, true, lugar, pabellones)
      await asignarPabellonPartidoSincronizado(client, otro.partidoId, false, lugar, pabellones)
    })
    expect(await ocupadas(otro.eventoId)).toEqual([])
  })

  it('guardar sin cambiar la ocupación no la marca como manual', async () => {
    const { pabellonId } = await crearPabellon(2)
    const lugar = `Pabellón de prueba ${pabellonId}`
    const pabellones = [{ id: pabellonId, nombre: lugar, direccion: null }]
    const { partidoId, eventoId } = await crearPartido(await crearEquipo(), { lugar })

    await conTransaccionPropietario(async (client) => {
      await asignarPabellonPartidoSincronizado(client, partidoId, true, lugar, pabellones)
      await guardarOcupacionManual(client, partidoId, eventoId, { pabellonId, canchaIds: null })
    })

    const { data } = await admin.from('partidos').select('canchas_manual').eq('id', partidoId).single()
    expect(data?.canchas_manual).toBe(false)
  })
})

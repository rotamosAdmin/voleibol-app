import { randomUUID } from 'node:crypto'
import { refresh } from 'next/cache'
import { describe, it, expect, afterAll, vi } from 'vitest'
import {
  crearPartido,
  actualizarPartido,
  cambiarEstadoPartido,
  guardarResultadoPartido,
  quitarResultadoPartido,
  type DatosPartido,
} from '@/app/admin/temporadas/partidosActions'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Feature #346 (Fase 5 núcleo del análisis #239): alta/edición/cambio de
// estado de partidos, colgando de `eventos` igual que `sesiones` (#345).
// Sin detección de conflictos de cancha (fuera de alcance) — los casos con
// sede local no comprueban solapes, así que no hace falta una cancha propia
// por test (a diferencia de lo que exige un test de "sin conflicto").
const CANCHA_SEED_ID = '00000000-0000-0000-0000-000000000002'
const PABELLON_SEED_ID = '00000000-0000-0000-0000-000000000001'

async function crearEquipoDePrueba(): Promise<string> {
  const nombre = `Equipo de prueba ${randomUUID()}`
  const { data, error } = await admin.from('equipos').insert({ nombre }).select('id').single()
  if (error || !data) throw new Error(`No se pudo crear el equipo de prueba: ${error?.message}`)
  return limpieza.equipo(data.id as string)
}

function datosVisitante(equipoId: string): DatosPartido {
  return {
    equipoId,
    rival: `Rival de prueba ${randomUUID()}`,
    fechaHoraISO: '2030-10-05T18:00:00+02:00',
    esLocal: false,
    ocupacion: null,
    lugar: 'Pabellón del rival',
    direccion: null,
    jornada: 'Jornada 3',
    competicion: 'Liga autonómica',
    entrenadorId: null,
  }
}

describe('crearPartido', () => {
  it('un admin puede crear un partido de visitante: crea el evento y el partido colgado de él', async () => {
    const equipoId = await crearEquipoDePrueba()
    const datos = datosVisitante(equipoId)

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => crearPartido(datos))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: evento } = await admin
      .from('eventos')
      .select('id, tipo, equipo_id, cancha_id, fecha_hora, estado')
      .eq('equipo_id', equipoId)
      .single()
    expect(evento?.tipo).toBe('partido')
    expect(evento?.cancha_id).toBeNull()
    expect(evento?.estado).toBe('pendiente')

    const { data: partido } = await admin
      .from('partidos')
      .select('rival, es_local, lugar, jornada, competicion, estado, evento_id')
      .eq('evento_id', evento!.id)
      .single()
    expect(partido?.rival).toBe(datos.rival)
    expect(partido?.es_local).toBe(false)
    expect(partido?.lugar).toBe(datos.lugar)
    expect(partido?.estado).toBe('pendiente_programacion')
  })

  it('issue #438: un admin puede crear un partido de visitante con dirección', async () => {
    const equipoId = await crearEquipoDePrueba()
    const datos: DatosPartido = { ...datosVisitante(equipoId), direccion: 'Calle Falsa 123, Torrejón' }

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => crearPartido(datos))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: evento } = await admin.from('eventos').select('id').eq('equipo_id', equipoId).single()
    const { data: partido } = await admin.from('partidos').select('direccion').eq('evento_id', evento!.id).single()
    expect(partido?.direccion).toBe('Calle Falsa 123, Torrejón')
  })

  it('un admin puede crear un partido local con cancha propia', async () => {
    const equipoId = await crearEquipoDePrueba()
    const datos: DatosPartido = { ...datosVisitante(equipoId), esLocal: true, ocupacion: { pabellonId: PABELLON_SEED_ID, canchaIds: [CANCHA_SEED_ID] }, lugar: null, direccion: null }

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => crearPartido(datos))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: evento } = await admin.from('eventos').select('id, cancha_id').eq('equipo_id', equipoId).single()
    expect(evento?.cancha_id).toBe(CANCHA_SEED_ID)

    const { data: partido } = await admin.from('partidos').select('es_local, lugar').eq('evento_id', evento!.id).single()
    expect(partido?.es_local).toBe(true)
    expect(partido?.lugar).toBeNull()
  })

  it('rechaza un partido local sin cancha y uno visitante sin lugar', async () => {
    const equipoId = await crearEquipoDePrueba()

    const sinCancha = await accionComo('admin', () => crearPartido({ ...datosVisitante(equipoId), esLocal: true, ocupacion: null }))
    expect(sinCancha.ok).toBe(false)
    if (!sinCancha.ok) expect(sinCancha.error).toMatch(/pabell/i)

    const sinLugar = await accionComo('admin', () => crearPartido({ ...datosVisitante(equipoId), lugar: null }))
    expect(sinLugar.ok).toBe(false)
    if (!sinLugar.ok) expect(sinLugar.error).toMatch(/lugar/i)

    const { count } = await admin.from('eventos').select('id', { count: 'exact', head: true }).eq('equipo_id', equipoId)
    expect(count).toBe(0)
  })

  it('un entrenador (no admin) NO puede crear un partido', async () => {
    const equipoId = await crearEquipoDePrueba()

    const resultado = await accionComo('entrenadorPrincipal', () => crearPartido(datosVisitante(equipoId)))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)

    const { count } = await admin.from('eventos').select('id', { count: 'exact', head: true }).eq('equipo_id', equipoId)
    expect(count).toBe(0)
  })
})

describe('actualizarPartido / cambiarEstadoPartido', () => {
  async function crearPartidoDePrueba(equipoId: string): Promise<string> {
    const datos = datosVisitante(equipoId)
    const resultado = await accionComo('admin', () => crearPartido(datos))
    if (!resultado.ok) throw new Error('No se pudo crear el partido de prueba: ' + resultado.error)
    const { data } = await admin.from('eventos').select('id').eq('equipo_id', equipoId).single()
    const { data: partido } = await admin.from('partidos').select('id').eq('evento_id', data!.id).single()
    return partido!.id as string
  }

  it('un admin puede editar cualquier campo de un partido existente', async () => {
    const equipoId = await crearEquipoDePrueba()
    const partidoId = await crearPartidoDePrueba(equipoId)

    const nuevosDatos: DatosPartido = {
      equipoId,
      rival: 'Rival editado',
      fechaHoraISO: '2030-11-12T20:30:00+01:00',
      esLocal: true,
      ocupacion: { pabellonId: PABELLON_SEED_ID, canchaIds: [CANCHA_SEED_ID] },
      lugar: null,
      direccion: null,
      jornada: 'Jornada 7',
      competicion: 'Copa',
      entrenadorId: null,
    }

    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => actualizarPartido(partidoId, nuevosDatos))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: partido } = await admin
      .from('partidos')
      .select('rival, es_local, jornada, competicion, evento_id')
      .eq('id', partidoId)
      .single()
    expect(partido?.rival).toBe('Rival editado')
    expect(partido?.es_local).toBe(true)
    expect(partido?.jornada).toBe('Jornada 7')

    const { data: evento } = await admin.from('eventos').select('cancha_id').eq('id', partido!.evento_id as string).single()
    expect(evento?.cancha_id).toBe(CANCHA_SEED_ID)
  })

  it('un entrenador (no admin) NO puede editar un partido', async () => {
    const equipoId = await crearEquipoDePrueba()
    const partidoId = await crearPartidoDePrueba(equipoId)

    const resultado = await accionComo('entrenadorPrincipal', () => actualizarPartido(partidoId, datosVisitante(equipoId)))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)
  })

  it('un admin puede cambiar el estado de un partido (incluida la gestión de aplazamiento)', async () => {
    const equipoId = await crearEquipoDePrueba()
    const partidoId = await crearPartidoDePrueba(equipoId)

    vi.mocked(refresh).mockClear()
    const solicitud = await accionComo('admin', () => cambiarEstadoPartido(partidoId, 'solicitud_aplazamiento'))
    expect(solicitud).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    vi.mocked(refresh).mockClear()
    const aplazado = await accionComo('admin', () => cambiarEstadoPartido(partidoId, 'aplazado'))
    expect(aplazado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()

    const { data: partido } = await admin.from('partidos').select('estado').eq('id', partidoId).single()
    expect(partido?.estado).toBe('aplazado')
  })

  it('cambiar el estado de un partido NO toca el estado de calendario del evento', async () => {
    const equipoId = await crearEquipoDePrueba()
    const partidoId = await crearPartidoDePrueba(equipoId)
    const { data: partidoAntes } = await admin.from('partidos').select('evento_id').eq('id', partidoId).single()

    await accionComo('admin', () => cambiarEstadoPartido(partidoId, 'cancelado'))

    const { data: evento } = await admin.from('eventos').select('estado').eq('id', partidoAntes!.evento_id as string).single()
    expect(evento?.estado).toBe('pendiente')
  })

  it('un entrenador (no admin) NO puede cambiar el estado de un partido', async () => {
    const equipoId = await crearEquipoDePrueba()
    const partidoId = await crearPartidoDePrueba(equipoId)

    const resultado = await accionComo('entrenadorPrincipal', () => cambiarEstadoPartido(partidoId, 'cancelado'))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/administrador/i)

    const { data: partido } = await admin.from('partidos').select('estado').eq('id', partidoId).single()
    expect(partido?.estado).toBe('pendiente_programacion')
  })
})

describe('guardarResultadoPartido / quitarResultadoPartido (feature #799)', () => {
  async function crearPartidoJugado(equipoId: string, fechaHoraISO = '2024-10-05T18:00:00+02:00'): Promise<string> {
    const resultado = await accionComo('admin', () => crearPartido({ ...datosVisitante(equipoId), fechaHoraISO }))
    if (!resultado.ok) throw new Error('No se pudo crear el partido de prueba: ' + resultado.error)
    const { data } = await admin.from('eventos').select('id').eq('equipo_id', equipoId).single()
    const { data: partido } = await admin.from('partidos').select('id').eq('evento_id', data!.id).single()
    return partido!.id as string
  }

  const leer = async (partidoId: string) =>
    (
      await admin
        .from('partidos')
        .select('estado, resultado_manual, sets_favor, sets_contra, set1_favor, set1_contra, set4_favor, set5_favor')
        .eq('id', partidoId)
        .single()
    ).data

  const RESULTADO = {
    setsFavor: 3,
    setsContra: 1,
    parciales: [
      { favor: 25, contra: 20 },
      { favor: 22, contra: 25 },
      { favor: 25, contra: 18 },
      { favor: 25, contra: 23 },
    ],
  }

  it('en un partido manual deja el marcador y lo finaliza, sin marca de resultado manual', async () => {
    const partidoId = await crearPartidoJugado(await crearEquipoDePrueba())

    expect(await accionComo('admin', () => guardarResultadoPartido(partidoId, RESULTADO))).toEqual({ ok: true })
    expect(await leer(partidoId)).toEqual({
      estado: 'finalizado',
      resultado_manual: false,
      sets_favor: 3,
      sets_contra: 1,
      set1_favor: 25,
      set1_contra: 20,
      set4_favor: 25,
      set5_favor: null,
    })
  })

  it('en un partido sincronizado lo marca como resultado manual; «Quitar resultado» lo deja como estaba', async () => {
    const partidoId = await crearPartidoJugado(await crearEquipoDePrueba())
    await admin.from('partidos').update({ origen: 'sincronizado', external_id: `x-${randomUUID()}` }).eq('id', partidoId)

    expect(await accionComo('admin', () => guardarResultadoPartido(partidoId, { setsFavor: 0, setsContra: 3, parciales: [] }))).toEqual({ ok: true })
    expect(await leer(partidoId)).toMatchObject({ estado: 'finalizado', resultado_manual: true, sets_favor: 0, sets_contra: 3, set1_favor: null })

    expect(await accionComo('admin', () => quitarResultadoPartido(partidoId))).toEqual({ ok: true })
    expect(await leer(partidoId)).toMatchObject({ estado: 'confirmado', resultado_manual: false, sets_favor: null, sets_contra: null })
  })

  it('rechaza un resultado no válido o de un partido que aún no ha empezado', async () => {
    const equipoId = await crearEquipoDePrueba()
    const partidoId = await crearPartidoJugado(equipoId)
    expect(await accionComo('admin', () => guardarResultadoPartido(partidoId, { setsFavor: 2, setsContra: 2, parciales: [] }))).toEqual({
      ok: false,
      error: 'Un partido de voleibol no puede terminar en empate.',
    })

    const futuroId = await crearPartidoJugado(await crearEquipoDePrueba(), '2099-10-05T18:00:00+02:00')
    expect(await accionComo('admin', () => guardarResultadoPartido(futuroId, RESULTADO))).toEqual({ ok: false, error: 'El partido todavía no ha empezado.' })
    expect(await leer(futuroId)).toMatchObject({ sets_favor: null })
  })

  it('un entrenador (no admin) no puede poner ni quitar el resultado', async () => {
    const partidoId = await crearPartidoJugado(await crearEquipoDePrueba())
    const guardar = await accionComo('entrenadorPrincipal', () => guardarResultadoPartido(partidoId, RESULTADO))
    const quitar = await accionComo('entrenadorPrincipal', () => quitarResultadoPartido(partidoId))
    expect(guardar.ok).toBe(false)
    expect(quitar.ok).toBe(false)
    expect(await leer(partidoId)).toMatchObject({ sets_favor: null })
  })
})

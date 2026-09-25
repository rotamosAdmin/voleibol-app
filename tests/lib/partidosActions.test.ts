import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { crearPartido, actualizarPartido, cambiarEstadoPartido, type DatosPartido } from '@/app/admin/temporadas/actions'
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
    canchaId: null,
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

    const resultado = await accionComo('admin', () => crearPartido(datos))
    expect(resultado).toEqual({ ok: true })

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

    const resultado = await accionComo('admin', () => crearPartido(datos))
    expect(resultado).toEqual({ ok: true })

    const { data: evento } = await admin.from('eventos').select('id').eq('equipo_id', equipoId).single()
    const { data: partido } = await admin.from('partidos').select('direccion').eq('evento_id', evento!.id).single()
    expect(partido?.direccion).toBe('Calle Falsa 123, Torrejón')
  })

  it('un admin puede crear un partido local con cancha propia', async () => {
    const equipoId = await crearEquipoDePrueba()
    const datos: DatosPartido = { ...datosVisitante(equipoId), esLocal: true, canchaId: CANCHA_SEED_ID, lugar: null, direccion: null }

    const resultado = await accionComo('admin', () => crearPartido(datos))
    expect(resultado).toEqual({ ok: true })

    const { data: evento } = await admin.from('eventos').select('id, cancha_id').eq('equipo_id', equipoId).single()
    expect(evento?.cancha_id).toBe(CANCHA_SEED_ID)

    const { data: partido } = await admin.from('partidos').select('es_local, lugar').eq('evento_id', evento!.id).single()
    expect(partido?.es_local).toBe(true)
    expect(partido?.lugar).toBeNull()
  })

  it('rechaza un partido local sin cancha y uno visitante sin lugar', async () => {
    const equipoId = await crearEquipoDePrueba()

    const sinCancha = await accionComo('admin', () => crearPartido({ ...datosVisitante(equipoId), esLocal: true, canchaId: null }))
    expect(sinCancha.ok).toBe(false)
    if (!sinCancha.ok) expect(sinCancha.error).toMatch(/cancha/i)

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
      canchaId: CANCHA_SEED_ID,
      lugar: null,
      direccion: null,
      jornada: 'Jornada 7',
      competicion: 'Copa',
      entrenadorId: null,
    }

    const resultado = await accionComo('admin', () => actualizarPartido(partidoId, nuevosDatos))
    expect(resultado).toEqual({ ok: true })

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

    const solicitud = await accionComo('admin', () => cambiarEstadoPartido(partidoId, 'solicitud_aplazamiento'))
    expect(solicitud).toEqual({ ok: true })

    const aplazado = await accionComo('admin', () => cambiarEstadoPartido(partidoId, 'aplazado'))
    expect(aplazado).toEqual({ ok: true })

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

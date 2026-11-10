import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerInformacionEquipo, obtenerTemporadaDeEquipo } from '@/lib/equipos/obtenerInformacionEquipo'
import { obtenerInformacionEquipoAction } from '@/lib/actions/informacionEquipo'
import { admin, idDeUsuarioDePrueba } from '../setup/seedUsuarios'
import { accionComo } from '../setup/peticionComo'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #1066: lectura de la información de un equipo (competiciones, clasificación y partidos de la competición).
// Las lecturas corren en nombre de un usuario del club (RLS real, feature #583).

let usuarioId: string
beforeAll(async () => {
  usuarioId = await idDeUsuarioDePrueba('entrenadorPrincipal')
})

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEquipo(nombre = `Equipo de prueba ${randomUUID()}`): Promise<string> {
  const { data, error } = await admin.from('equipos').insert({ nombre }).select('id').single()
  if (error || !data) throw new Error(`No se pudo crear el equipo de prueba: ${error?.message}`)
  return limpieza.equipo(data.id as string)
}

async function crearCompeticion(equipoId: string, nombre: string): Promise<string> {
  const { data: proveedor } = await admin.from('proveedores_competicion').select('id').eq('code', 'manual').single()
  const { data, error } = await admin
    .from('competiciones')
    .insert({ equipo_id: equipoId, proveedor_id: proveedor!.id, external_id: `manual-${randomUUID()}`, nombre })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la competición de prueba: ${error?.message}`)
  return limpieza.competicion(data.id as string)
}

describe('obtenerInformacionEquipo', () => {
  it('un equipo que no existe no tiene información', async () => {
    expect(await conTransaccion((c) => obtenerInformacionEquipo(c, randomUUID()), usuarioId)).toBeNull()
  })

  it('un equipo sin competición enlazada devuelve la lista de competiciones vacía', async () => {
    const equipoId = await crearEquipo('Sin competición')
    const info = await conTransaccion((c) => obtenerInformacionEquipo(c, equipoId), usuarioId)
    expect(info).toMatchObject({ equipoId, nombre: 'Sin competición', competiciones: [] })
  })

  it('una competición sin clasificación ni partidos sincronizados no trae información', async () => {
    const equipoId = await crearEquipo()
    const competicionId = await crearCompeticion(equipoId, 'Liga vacía')
    const info = await conTransaccion((c) => obtenerInformacionEquipo(c, equipoId), usuarioId)
    expect(info!.competiciones).toEqual([
      expect.objectContaining({ competicionId, etiqueta: 'Liga vacía', totalEquipos: 0, cifras: null, informacion: null }),
    ])
  })

  it('calcula resumen, resultados y evolución con la clasificación y los partidos de la competición', async () => {
    const equipoId = await crearEquipo()
    const competicionId = await crearCompeticion(equipoId, 'Liga con datos')
    await admin.from('clasificaciones').insert([
      { competicion_id: competicionId, equipo_nombre: 'Nosotros', equipo_id: equipoId, posicion: 1, puntos: 3, partidos_jugados: 1, partidos_ganados: 1, partidos_perdidos: 0 },
      { competicion_id: competicionId, equipo_nombre: 'CV Leganés', posicion: 2, puntos: 0, partidos_jugados: 1, partidos_ganados: 0, partidos_perdidos: 1 },
    ])
    await admin.from('partidos_competicion').insert([
      {
        competicion_id: competicionId,
        external_id: randomUUID(),
        jornada: '1',
        fecha_hora: '2026-10-10T16:00:00Z',
        local_nombre: 'Nosotros',
        visitante_nombre: 'CV Leganés',
        estado: 'finalizado',
        sets_local: 3,
        sets_visitante: 0,
        detalle_sets: [{ local: 25, visitante: 20 }, { local: 25, visitante: 18 }, { local: 25, visitante: 22 }],
      },
      {
        competicion_id: competicionId,
        external_id: randomUUID(),
        jornada: '2',
        fecha_hora: '2026-10-17T16:00:00Z',
        local_nombre: 'CV Leganés',
        visitante_nombre: 'Nosotros',
        estado: 'confirmado',
      },
    ])

    const info = await conTransaccion((c) => obtenerInformacionEquipo(c, equipoId), usuarioId)
    const competicion = info!.competiciones[0]
    expect(competicion).toMatchObject({ totalEquipos: 2, faltaResultadoManual: false })
    expect(competicion.cifras).toMatchObject({ posicion: 1, puntos: 3, jugados: 1, ganados: 1 })
    expect(competicion.informacion!.resultados).toEqual([
      expect.objectContaining({ jornada: '1', esLocal: true, rival: 'CV Leganés', setsFavor: 3, setsContra: 0 }),
    ])
    expect(competicion.informacion!.evolucion).toEqual([{ jornada: '1', puntos: 3, posicion: 1, totalEquipos: 2 }])
    expect(competicion.informacion!.coincideConOficial).toBe(true)
    expect(competicion.informacion!.proximos).toEqual([expect.objectContaining({ jornada: '2', esLocal: false, rival: 'CV Leganés' })])
  })

  it('con varias competiciones, la vigente (sin fecha de fin) va primero', async () => {
    const equipoId = await crearEquipo()
    const terminada = await crearCompeticion(equipoId, 'Terminada')
    await admin.from('competiciones').update({ fecha_fin: '2020-01-01' }).eq('id', terminada)
    const vigente = await crearCompeticion(equipoId, 'Vigente')

    const info = await conTransaccion((c) => obtenerInformacionEquipo(c, equipoId), usuarioId)
    expect(info!.competiciones.map((c) => c.competicionId)).toEqual([vigente, terminada])
  })
})

describe('obtenerTemporadaDeEquipo', () => {
  it('devuelve la temporada del equipo, o null si no existe', async () => {
    const equipoId = await crearEquipo()
    const { data } = await admin.from('equipos').select('temporada_id').eq('id', equipoId).single()
    expect(await conTransaccion((c) => obtenerTemporadaDeEquipo(c, equipoId), usuarioId)).toBe(data!.temporada_id)
    expect(await conTransaccion((c) => obtenerTemporadaDeEquipo(c, randomUUID()), usuarioId)).toBeNull()
  })
})

describe('obtenerInformacionEquipoAction', () => {
  it('cualquier persona con sesión obtiene la información de un equipo', async () => {
    const equipoId = await crearEquipo('Equipo de la acción')
    for (const usuario of ['entrenadorPrincipal', 'admin'] as const) {
      const info = await accionComo(usuario, () => obtenerInformacionEquipoAction(equipoId))
      expect(info).toMatchObject({ equipoId, nombre: 'Equipo de la acción' })
    }
  })

  it('un id que no es un uuid o un equipo que no existe devuelven null', async () => {
    expect(await accionComo('admin', () => obtenerInformacionEquipoAction('no-es-un-uuid'))).toBeNull()
    expect(await accionComo('admin', () => obtenerInformacionEquipoAction(randomUUID()))).toBeNull()
  })
})

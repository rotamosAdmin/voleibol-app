import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, afterAll } from 'vitest'
import {
  anadirPabellonDelClubLiga,
  anadirParticipantePropioLiga,
  confirmarJornadaLiga,
  eliminarJornadaLiga,
  guardarEdicionLiga,
  guardarPabellonExternoLiga,
  guardarParticipanteExternoLiga,
  proponerJornadaLiga,
  quitarPabellonDeLiga,
  quitarParticipanteLiga,
} from '@/app/admin/ligas/actions'
import { cambiarEstadoPartido, quitarResultadoPartido } from '@/app/admin/temporadas/actions'
import { obtenerCabeceraEdicion, obtenerParticipantes, obtenerPabellonesLiga } from '@/lib/ligas/edicionLiga'
import { obtenerJornadas } from '@/lib/ligas/jornadasLigaDb'
import { REGLAS_LIGA_POR_DEFECTO } from '@/lib/ligas/reglasLiga'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #830: jornadas de una edición de liga, contra la BD local real.
// Todo lo que se crea se registra para borrarlo; las ediciones (y con ellas
// jornadas, partidos de liga, eventos y partidos materializados) caen antes
// que los equipos y pabellones, como hace `limpiar()`.

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// El aviso por email de un solape de entrenador no se envía en los tests.
vi.mock('@/lib/partidos/conflictosPartido', () => ({
  conflictosPartidoDeEstaTransaccion: vi.fn().mockResolvedValue(null),
  notificarConflictosPartido: vi.fn(),
}))

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

const FECHA = '2033-11-05'

async function crearTemporada(): Promise<string> {
  const { data, error } = await admin
    .from('temporadas')
    .insert({ nombre: `Temporada de prueba ${randomUUID()}`, fecha_inicio: '2033-09-01', fecha_fin: '2034-06-30', activa: false, cerrada: false })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la temporada de prueba: ${error?.message}`)
  return limpieza.temporada(data.id as string)
}

async function crearEquipo(temporadaId: string): Promise<{ id: string; nombre: string }> {
  const id = randomUUID()
  const nombre = `Equipo de prueba ${id}`
  const { error } = await admin.from('equipos').insert({ id, nombre, temporada_id: temporadaId })
  if (error) throw new Error(`No se pudo crear el equipo de prueba: ${error.message}`)
  limpieza.equipo(id)
  return { id, nombre }
}

async function crearPabellon(): Promise<{ id: string; canchas: string[] }> {
  const id = randomUUID()
  const { error } = await admin.from('pabellones').insert({ id, nombre: `Pabellón de prueba ${id}` })
  if (error) throw new Error(`No se pudo crear el pabellón de prueba: ${error.message}`)
  limpieza.pabellon(id)
  const canchas: string[] = []
  for (const nombre of ['Pista A', 'Pista B']) {
    const { data, error: errorCancha } = await admin.from('canchas').insert({ pabellon_id: id, nombre }).select('id').single()
    if (errorCancha || !data) throw new Error(`No se pudo crear la cancha de prueba: ${errorCancha?.message}`)
    canchas.push(data.id as string)
  }
  return { id, canchas }
}

/** Edición con participantes (2 propios + 2 externos) y un pabellón del club y otro externo. */
async function crearEscenario() {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<{ id: string }>(
      `insert into proveedores_competicion (code, nombre, tipo, adaptador, activo, logo_url)
       values ($1, $2, 'liga', 'liga', true, 'http://x/l.png') returning id`,
      [`liga-${randomUUID().slice(0, 8)}`, `Liga de prueba ${randomUUID()}`]
    )
  )
  const ligaId = limpieza.liga(rows[0].id)
  const temporadaId = await crearTemporada()
  const alta = await accionComo('admin', () => guardarEdicionLiga(ligaId, temporadaId, REGLAS_LIGA_POR_DEFECTO))
  if (!alta.ok) throw new Error(alta.error)
  const edicionId = (await conTransaccionPropietario((client) => obtenerCabeceraEdicion(client, ligaId, temporadaId)))!.id

  const equipo1 = await crearEquipo(temporadaId)
  const equipo2 = await crearEquipo(temporadaId)
  await accionComo('admin', () => anadirParticipantePropioLiga(edicionId, equipo1.id))
  await accionComo('admin', () => anadirParticipantePropioLiga(edicionId, equipo2.id))
  await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, null, { nombre: 'Club X 1', clubNombre: 'Club X' }))
  await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, null, { nombre: 'Club Y 1', clubNombre: 'Club Y' }))

  const pabellonClub = await crearPabellon()
  await accionComo('admin', () => anadirPabellonDelClubLiga(edicionId, pabellonClub.id, pabellonClub.canchas[0], pabellonClub.canchas[1]))
  await accionComo('admin', () =>
    guardarPabellonExternoLiga(edicionId, null, { nombre: 'Pabellón Norte', direccion: 'Calle Mayor 1', cancha1Nombre: 'Cancha 1', cancha2Nombre: 'Cancha 2' })
  )

  const lista = await conTransaccionPropietario((client) => obtenerParticipantes(client, edicionId))
  const pabs = await conTransaccionPropietario((client) => obtenerPabellonesLiga(client, edicionId))
  const por = (nombre: string) => lista.find((p) => p.nombre === nombre)!.id
  return {
    ligaId,
    temporadaId,
    edicionId,
    equipo1,
    equipo2,
    pabellonClub,
    p1: por(equipo1.nombre),
    p2: por(equipo2.nombre),
    x: por('Club X 1'),
    y: por('Club Y 1'),
    ligaPabellonClub: pabs.find((p) => p.delClub)!.id,
    ligaPabellonExterno: pabs.find((p) => !p.delClub)!.id,
  }
}

const entrada = (e: { ligaPabellonClub: string }, ids: string[], extra: Record<string, unknown> = {}) => ({
  ligaPabellonId: e.ligaPabellonClub,
  equipoIds: ids,
  fecha: FECHA,
  horaInicio: '10:00',
  duracionMin: 60,
  partidosPorEquipo: 2,
  ...extra,
})

const jornadas = (edicionId: string) => conTransaccionPropietario((client) => obtenerJornadas(client, edicionId))

const eventosDeLiga = (edicionId: string) =>
  conTransaccionPropietario((client) =>
    client.query<{ equipo_id: string; cancha_id: string | null; es_local: boolean; rival: string; origen: string; jornada: string; hora: string; duracion_minutos: number }>(
      `select e.equipo_id, e.cancha_id, p.es_local, p.rival, p.origen, p.jornada, e.duracion_minutos,
              to_char(e.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') as hora
         from eventos e
         join partidos p on p.evento_id = e.id
         join liga_partidos lp on lp.id = e.liga_partido_id
        where lp.edicion_id = $1
        order by e.fecha_hora, p.es_local desc`,
      [edicionId]
    )
  ).then((r) => r.rows)

describe('proponerJornadaLiga', () => {
  it('propone cruces válidos entre los equipos elegidos, sin repetidos, y es determinista por semilla', async () => {
    const e = await crearEscenario()
    const ids = [e.p1, e.p2, e.x, e.y]

    const a = await accionComo('admin', () => proponerJornadaLiga(e.edicionId, entrada(e, ids), 11))
    const b = await accionComo('admin', () => proponerJornadaLiga(e.edicionId, entrada(e, ids), 11))

    expect(a.ok && b.ok).toBe(true)
    if (!a.ok || !b.ok) return
    expect(a.partidos).toEqual(b.partidos)
    expect(a.faltan).toEqual([])
    expect(a.partidos).toHaveLength(4)
    const claves = a.partidos.map((p) => [p.localId, p.visitanteId].sort().join('|'))
    expect(new Set(claves).size).toBe(4)
  })

  it('exige permiso: un entrenador no puede', async () => {
    const e = await crearEscenario()
    const r = await accionComo('entrenadorPrincipal', () => proponerJornadaLiga(e.edicionId, entrada(e, [e.p1, e.p2])))
    expect(r.ok).toBe(false)
  })

  it('rechaza entradas mal formadas y equipos que no son de la edición', async () => {
    const e = await crearEscenario()
    expect((await accionComo('admin', () => proponerJornadaLiga(e.edicionId, entrada(e, [e.p1, e.p2], { fecha: '2033-02-30' })))).ok).toBe(false)
    expect((await accionComo('admin', () => proponerJornadaLiga(e.edicionId, entrada(e, [e.p1, randomUUID()])))).ok).toBe(false)
    expect((await accionComo('admin', () => proponerJornadaLiga(e.edicionId, entrada(e, [e.p1])))).ok).toBe(false)
  })
})

describe('confirmarJornadaLiga', () => {
  it('guarda la jornada y ocupa el cuadrante: un evento y un partido de liga por equipo propio', async () => {
    const e = await crearEscenario()
    const partidos = [{ localId: e.p1, visitanteId: e.x, franja: 0, cancha: 1 }]

    const r = await accionComo('admin', () => confirmarJornadaLiga(e.edicionId, entrada(e, [e.p1, e.x]), partidos))

    expect(r).toMatchObject({ ok: true })
    const lista = await jornadas(e.edicionId)
    expect(lista).toHaveLength(1)
    expect(lista[0]).toMatchObject({ numero: 1, fecha: FECHA, horaInicio: '10:00', duracionMin: 60 })
    expect(lista[0].partidos[0]).toMatchObject({ localNombre: e.equipo1.nombre, visitanteNombre: 'Club X 1', hora: '10:00', estado: 'pendiente' })

    const eventos = await eventosDeLiga(e.edicionId)
    expect(eventos).toHaveLength(1)
    expect(eventos[0]).toMatchObject({
      equipo_id: e.equipo1.id,
      cancha_id: e.pabellonClub.canchas[0],
      es_local: true,
      rival: 'Club X 1',
      origen: 'liga',
      jornada: 'Jornada 1',
      hora: '10:00',
      duracion_minutos: 60,
    })
  })

  it('entre dos equipos del club: el segundo consta como visitante en ese pabellón, sin cancha propia', async () => {
    const e = await crearEscenario()
    const partidos = [{ localId: e.p1, visitanteId: e.p2, franja: 1, cancha: 2 }]

    await accionComo('admin', () => confirmarJornadaLiga(e.edicionId, entrada(e, [e.p1, e.p2]), partidos))

    const eventos = await eventosDeLiga(e.edicionId)
    expect(eventos).toHaveLength(2)
    expect(eventos[0]).toMatchObject({ equipo_id: e.equipo1.id, es_local: true, cancha_id: e.pabellonClub.canchas[1], hora: '11:00' })
    expect(eventos[1]).toMatchObject({ equipo_id: e.equipo2.id, es_local: false, cancha_id: null, hora: '11:00' })
  })

  it('en un pabellón externo no toca el cuadrante', async () => {
    const e = await crearEscenario()
    const partidos = [{ localId: e.p1, visitanteId: e.x, franja: 0, cancha: 1 }]

    const r = await accionComo('admin', () => confirmarJornadaLiga(e.edicionId, entrada(e, [e.p1, e.x], { ligaPabellonId: e.ligaPabellonExterno }), partidos))

    expect(r).toMatchObject({ ok: true, avisos: [] })
    expect((await jornadas(e.edicionId))[0].partidos).toHaveLength(1)
    expect(await eventosDeLiga(e.edicionId)).toHaveLength(0)
  })

  it('no admite un cruce ya programado en otra jornada ni un equipo en las dos canchas a la vez', async () => {
    const e = await crearEscenario()
    await accionComo('admin', () => confirmarJornadaLiga(e.edicionId, entrada(e, [e.p1, e.x]), [{ localId: e.p1, visitanteId: e.x, franja: 0, cancha: 1 }]))

    const repetido = await accionComo('admin', () =>
      confirmarJornadaLiga(e.edicionId, entrada(e, [e.p1, e.x], { fecha: '2033-11-12' }), [{ localId: e.x, visitanteId: e.p1, franja: 0, cancha: 1 }])
    )
    const doble = await accionComo('admin', () =>
      confirmarJornadaLiga(e.edicionId, entrada(e, [e.p1, e.x, e.y], { fecha: '2033-11-19' }), [
        { localId: e.p1, visitanteId: e.y, franja: 0, cancha: 1 },
        { localId: e.p1, visitanteId: e.p2, franja: 0, cancha: 2 },
      ])
    )

    expect(repetido.ok).toBe(false)
    expect(doble.ok).toBe(false)
    expect(await jornadas(e.edicionId)).toHaveLength(1)
  })

  it('numera las jornadas de la edición de forma consecutiva', async () => {
    const e = await crearEscenario()
    await accionComo('admin', () => confirmarJornadaLiga(e.edicionId, entrada(e, [e.p1, e.x]), [{ localId: e.p1, visitanteId: e.x, franja: 0, cancha: 1 }]))
    await accionComo('admin', () =>
      confirmarJornadaLiga(e.edicionId, entrada(e, [e.p1, e.y], { fecha: '2033-11-12' }), [{ localId: e.p1, visitanteId: e.y, franja: 0, cancha: 1 }])
    )

    expect((await jornadas(e.edicionId)).map((j) => j.numero)).toEqual([1, 2])
  })

  it('avisa (sin bloquear) si la cancha ya tiene un partido del club a esa hora', async () => {
    const e = await crearEscenario()
    const otro = await crearEquipo(e.temporadaId)
    const evento = await conTransaccionPropietario((client) =>
      client.query<{ id: string }>(
        `insert into eventos (tipo, equipo_id, cancha_id, fecha_hora, duracion_minutos, estado)
         values ('partido', $1, $2, '2033-11-05T10:00:00+01:00', 90, 'pendiente') returning id`,
        [otro.id, e.pabellonClub.canchas[0]]
      )
    )
    await conTransaccionPropietario((client) =>
      client.query(`insert into partidos (evento_id, rival, es_local) values ($1, 'Rival', true)`, [evento.rows[0].id])
    )

    const r = await accionComo('admin', () => confirmarJornadaLiga(e.edicionId, entrada(e, [e.p1, e.x]), [{ localId: e.p1, visitanteId: e.x, franja: 0, cancha: 1 }]))

    expect(r).toMatchObject({ ok: true })
    if (r.ok) expect(r.avisos.length).toBeGreaterThan(0)
    expect(await jornadas(e.edicionId)).toHaveLength(1)
  })

  it('rechaza una temporada cerrada', async () => {
    const e = await crearEscenario()
    await admin.from('temporadas').update({ cerrada: true }).eq('id', e.temporadaId)

    const r = await accionComo('admin', () => confirmarJornadaLiga(e.edicionId, entrada(e, [e.p1, e.x]), [{ localId: e.p1, visitanteId: e.x, franja: 0, cancha: 1 }]))

    expect(r.ok).toBe(false)
    expect(await jornadas(e.edicionId)).toHaveLength(0)
  })
})

describe('partidos de liga en el módulo Partidos', () => {
  it('no se pueden modificar desde «Gestionar partido»: se gestionan desde Torneos y ligas', async () => {
    const e = await crearEscenario()
    await accionComo('admin', () => confirmarJornadaLiga(e.edicionId, entrada(e, [e.p1, e.x]), [{ localId: e.p1, visitanteId: e.x, franja: 0, cancha: 1 }]))
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ id: string }>(
        `select p.id from partidos p join eventos ev on ev.id = p.evento_id join liga_partidos lp on lp.id = ev.liga_partido_id where lp.edicion_id = $1`,
        [e.edicionId]
      )
    )

    const estado = await accionComo('admin', () => cambiarEstadoPartido(rows[0].id, 'cancelado'))
    const resultado = await accionComo('admin', () => quitarResultadoPartido(rows[0].id))

    expect(estado).toMatchObject({ ok: false, error: expect.stringContaining('Torneos y ligas') })
    expect(resultado).toMatchObject({ ok: false, error: expect.stringContaining('Torneos y ligas') })
  })
})

describe('ganchos de la #829', () => {
  it('no se quita un participante con partidos ni un pabellón con jornadas', async () => {
    const e = await crearEscenario()
    await accionComo('admin', () => confirmarJornadaLiga(e.edicionId, entrada(e, [e.p1, e.x]), [{ localId: e.p1, visitanteId: e.x, franja: 0, cancha: 1 }]))

    expect((await accionComo('admin', () => quitarParticipanteLiga(e.x))).ok).toBe(false)
    expect((await accionComo('admin', () => quitarPabellonDeLiga(e.ligaPabellonClub))).ok).toBe(false)
    // Uno sin partidos sí se quita.
    expect(await accionComo('admin', () => quitarParticipanteLiga(e.y))).toEqual({ ok: true })
  })
})

describe('eliminarJornadaLiga', () => {
  it('borra la jornada con sus partidos y su huella en el cuadrante, y libera el cruce', async () => {
    const e = await crearEscenario()
    await accionComo('admin', () => confirmarJornadaLiga(e.edicionId, entrada(e, [e.p1, e.x]), [{ localId: e.p1, visitanteId: e.x, franja: 0, cancha: 1 }]))
    const [jornada] = await jornadas(e.edicionId)

    expect(await accionComo('admin', () => eliminarJornadaLiga(jornada.id))).toEqual({ ok: true })

    expect(await jornadas(e.edicionId)).toHaveLength(0)
    expect(await eventosDeLiga(e.edicionId)).toHaveLength(0)
    const otra = await accionComo('admin', () => confirmarJornadaLiga(e.edicionId, entrada(e, [e.p1, e.x]), [{ localId: e.p1, visitanteId: e.x, franja: 0, cancha: 1 }]))
    expect(otra.ok).toBe(true)
  })

  it('no elimina una jornada con partidos ya jugados', async () => {
    const e = await crearEscenario()
    await accionComo('admin', () => confirmarJornadaLiga(e.edicionId, entrada(e, [e.p1, e.x]), [{ localId: e.p1, visitanteId: e.x, franja: 0, cancha: 1 }]))
    const [jornada] = await jornadas(e.edicionId)
    await conTransaccionPropietario((client) => client.query("update liga_partidos set estado = 'finalizado' where jornada_id = $1", [jornada.id]))

    expect((await accionComo('admin', () => eliminarJornadaLiga(jornada.id))).ok).toBe(false)
  })
})

import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, afterAll } from 'vitest'
import { anadirPabellonDelClubLiga, guardarParticipanteExternoLiga } from '@/app/admin/ligas/edicionLigaActions'
import { confirmarJornadaLiga, fijarSorteoLiga } from '@/app/admin/ligas/jornadasLigaActions'
import { guardarEdicionLiga } from '@/app/admin/ligas/actions'
import { cambiarEstadoPartidoLiga, finalizarPartidoLiga } from '@/app/arbitro/actions'
import { obtenerClasificacionEdicion } from '@/lib/ligas/clasificacionDb'
import { obtenerCabeceraEdicion, obtenerParticipantes, obtenerPabellonesLiga } from '@/lib/ligas/edicionLiga'
import { obtenerPartidosLiga } from '@/lib/ligas/partidosLigaVista'
import { REGLAS_LIGA_POR_DEFECTO } from '@/lib/ligas/reglasLiga'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #832: clasificación de una edición de liga y sorteo manual de los
// empates, contra la BD local real. Los sorteos caen en cascada con la
// edición, que `limpieza.liga()` borra antes que temporada y pabellón.

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/partidos/conflictosPartido', () => ({
  conflictosPartidoDeEstaTransaccion: vi.fn().mockResolvedValue(null),
  notificarConflictosPartido: vi.fn(),
}))

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

const SETS_2_0 = [
  { local: 25, visitante: 20 },
  { local: 25, visitante: 20 },
]

async function crearEscenario() {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<{ id: string }>(
      `insert into proveedores_competicion (code, nombre, tipo, adaptador, activo, logo_url)
       values ($1, $2, 'liga', 'liga', true, 'http://x/l.png') returning id`,
      [`liga-${randomUUID().slice(0, 8)}`, `Liga de prueba ${randomUUID()}`]
    )
  )
  const ligaId = limpieza.liga(rows[0].id)
  const { data: temporada, error } = await admin
    .from('temporadas')
    .insert({ nombre: `Temporada de prueba ${randomUUID()}`, fecha_inicio: '2034-09-01', fecha_fin: '2035-06-30', activa: false, cerrada: false })
    .select('id')
    .single()
  if (error || !temporada) throw new Error(`No se pudo crear la temporada de prueba: ${error?.message}`)
  const temporadaId = limpieza.temporada(temporada.id as string)
  const alta = await accionComo('admin', () => guardarEdicionLiga(ligaId, temporadaId, REGLAS_LIGA_POR_DEFECTO))
  if (!alta.ok) throw new Error(alta.error)
  const edicionId = (await conTransaccionPropietario((client) => obtenerCabeceraEdicion(client, ligaId, temporadaId)))!.id

  for (const nombre of ['Club A 1', 'Club B 1', 'Club C 1', 'Club D 1']) {
    await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, null, { nombre, clubNombre: nombre.slice(0, 6) }))
  }
  const pabellonId = randomUUID()
  const { error: errorPabellon } = await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  if (errorPabellon) throw new Error(`No se pudo crear el pabellón de prueba: ${errorPabellon.message}`)
  limpieza.pabellon(pabellonId)
  const canchas: string[] = []
  for (const nombre of ['Pista A', 'Pista B']) {
    const { data } = await admin.from('canchas').insert({ pabellon_id: pabellonId, nombre }).select('id').single()
    canchas.push(data!.id as string)
  }
  await accionComo('admin', () => anadirPabellonDelClubLiga(edicionId, pabellonId, canchas[0], canchas[1]))

  const lista = await conTransaccionPropietario((client) => obtenerParticipantes(client, edicionId))
  const pabs = await conTransaccionPropietario((client) => obtenerPabellonesLiga(client, edicionId))
  const por = (nombre: string) => lista.find((p) => p.nombre === nombre)!.id
  return { edicionId, ligaPabellonId: pabs[0].id, a: por('Club A 1'), b: por('Club B 1'), c: por('Club C 1'), d: por('Club D 1') }
}
type Escenario = Awaited<ReturnType<typeof crearEscenario>>

/** Programa `local` - `visitante` en una jornada y, si `finalizar`, lo juega 2-0; devuelve el id del partido. */
async function jugar(e: Escenario, localId: string, visitanteId: string, dia: number, finalizar: boolean): Promise<string> {
  const r = await accionComo('admin', () =>
    confirmarJornadaLiga(
      e.edicionId,
      { ligaPabellonId: e.ligaPabellonId, equipoIds: [localId, visitanteId], fecha: `2034-11-${String(dia).padStart(2, '0')}`, horaInicio: '10:00', duracionMin: 60, partidosPorEquipo: 1 },
      [{ localId, visitanteId, franja: 0, cancha: 1 }]
    )
  )
  if (!r.ok) throw new Error(r.error)
  const partidos = await conTransaccionPropietario((client) => obtenerPartidosLiga(client, e.edicionId))
  const id = partidos.find((p) => p.localId === localId && p.visitanteId === visitanteId)!.id
  if (finalizar) {
    expect(await accionComo('admin', () => cambiarEstadoPartidoLiga(id, 'en_curso'))).toEqual({ ok: true })
    expect(await accionComo('admin', () => finalizarPartidoLiga(id, SETS_2_0))).toEqual({ ok: true })
  }
  return id
}

const clasificacion = (e: Escenario) => conTransaccionPropietario((client) => obtenerClasificacionEdicion(client, e.edicionId))
const sorteosGuardados = (e: Escenario) =>
  conTransaccionPropietario((client) => client.query<{ orden: string[] }>('select orden from liga_sorteos where edicion_id = $1', [e.edicionId]).then((r) => r.rows))

/** A-C y B-D finalizados 2-0 (A y B empatan sin partido entre ellos) y A-D sin jugar: no cuenta. */
async function escenarioConEmpate() {
  const e = await crearEscenario()
  await jugar(e, e.a, e.c, 10, true)
  await jugar(e, e.b, e.d, 11, true)
  await jugar(e, e.a, e.d, 12, false)
  return e
}

describe('clasificación de la edición', () => {
  it('cuenta solo los partidos finalizados y marca el empate sin resolver', async () => {
    const e = await escenarioConEmpate()
    const { filas, partidosJugados, setsPartido } = await clasificacion(e)

    expect(partidosJugados).toBe(2)
    expect(setsPartido).toBe(3)
    expect(filas.map((f) => f.puntos)).toEqual([3, 3, 0, 0])
    const primeros = filas.slice(0, 2)
    expect(primeros.map((f) => f.nombre).sort()).toEqual(['Club A 1', 'Club B 1'])
    expect(primeros.every((f) => f.posicion === 1 && f.empatePendiente)).toBe(true)
    expect(filas[2].posicion).toBe(3)
  })

  it('sin partidos finalizados nadie puntúa ni tiene empate pendiente', async () => {
    const e = await crearEscenario()
    const { filas, partidosJugados } = await clasificacion(e)

    expect(partidosJugados).toBe(0)
    expect(filas).toHaveLength(4)
    expect(filas.every((f) => f.puntos === 0 && !f.empatePendiente)).toBe(true)
  })
})

describe('fijarSorteoLiga', () => {
  it('guarda el orden, lo aplica y lo sustituye al volver a fijarlo', async () => {
    const e = await escenarioConEmpate()

    expect(await accionComo('admin', () => fijarSorteoLiga(e.edicionId, [e.b, e.a]))).toEqual({ ok: true })
    let { filas } = await clasificacion(e)
    expect(filas.slice(0, 2).map((f) => f.nombre)).toEqual(['Club B 1', 'Club A 1'])
    expect(filas.slice(0, 2).map((f) => f.posicion)).toEqual([1, 2])
    expect(filas.some((f) => f.posicion <= 2 && f.empatePendiente)).toBe(false)

    expect(await accionComo('admin', () => fijarSorteoLiga(e.edicionId, [e.a, e.b]))).toEqual({ ok: true })
    expect(await sorteosGuardados(e)).toEqual([{ orden: [e.a, e.b] }])
    ;({ filas } = await clasificacion(e))
    expect(filas.slice(0, 2).map((f) => f.nombre)).toEqual(['Club A 1', 'Club B 1'])
  })

  it('rechaza un empate que no existe o que ya no es ese', async () => {
    const e = await escenarioConEmpate()

    // A y C no están empatados.
    const r = await accionComo('admin', () => fijarSorteoLiga(e.edicionId, [e.a, e.c]))
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/ya ha cambiado/) })
    // Falta uno de los dos empatados.
    expect(await accionComo('admin', () => fijarSorteoLiga(e.edicionId, [e.a]))).toMatchObject({ ok: false })
    expect(await sorteosGuardados(e)).toEqual([])
  })

  it('rechaza órdenes mal formados', async () => {
    const e = await escenarioConEmpate()

    expect(await accionComo('admin', () => fijarSorteoLiga(e.edicionId, [e.a, e.a]))).toMatchObject({ ok: false })
    expect(await accionComo('admin', () => fijarSorteoLiga(e.edicionId, 'no es una lista'))).toMatchObject({ ok: false })
    expect(await accionComo('admin', () => fijarSorteoLiga(e.edicionId, ['no-es-un-uuid', e.a]))).toMatchObject({ ok: false })
    expect(await sorteosGuardados(e)).toEqual([])
  })

  it('un entrenador no puede fijar sorteos', async () => {
    const e = await escenarioConEmpate()

    const r = await accionComo('entrenadorPrincipal', () => fijarSorteoLiga(e.edicionId, [e.b, e.a]))
    expect(r).toMatchObject({ ok: false })
    expect(await sorteosGuardados(e)).toEqual([])
  })

  it('un sorteo deja de aplicarse si el empate cambia', async () => {
    const e = await escenarioConEmpate()
    expect(await accionComo('admin', () => fijarSorteoLiga(e.edicionId, [e.b, e.a]))).toEqual({ ok: true })

    // A gana ahora a D: ya no empata con B, y el sorteo guardado no pinta nada.
    const id = (await conTransaccionPropietario((client) => obtenerPartidosLiga(client, e.edicionId))).find((p) => p.localId === e.a && p.visitanteId === e.d)!.id
    expect(await accionComo('admin', () => cambiarEstadoPartidoLiga(id, 'en_curso'))).toEqual({ ok: true })
    expect(await accionComo('admin', () => finalizarPartidoLiga(id, SETS_2_0))).toEqual({ ok: true })

    const { filas } = await clasificacion(e)
    expect(filas[0].nombre).toBe('Club A 1')
    expect(filas.some((f) => f.empatePendiente && f.posicion === 1)).toBe(false)
    expect((await sorteosGuardados(e)).length).toBe(1)
  })
})

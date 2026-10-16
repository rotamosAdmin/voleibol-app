import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, afterAll } from 'vitest'
import {
  anadirPabellonDelClubLiga,
  anadirParticipantePropioLiga,
  confirmarJornadaLiga,
  guardarEdicionLiga,
  guardarParticipanteExternoLiga,
} from '@/app/admin/ligas/actions'
import { cambiarEstadoPartidoLiga, finalizarPartidoLiga, guardarMarcadorLiga, noPresentadoLiga } from '@/app/arbitro/actions'
import { crearSesion } from '@/lib/auth/sesion'
import { obtenerCabeceraEdicion, obtenerParticipantes, obtenerPabellonesLiga } from '@/lib/ligas/edicionLiga'
import { obtenerPartidosLiga } from '@/lib/ligas/resultadosLigaDb'
import { REGLAS_LIGA_POR_DEFECTO } from '@/lib/ligas/reglasLiga'
import { accionComo, construirCookieSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #831: rol árbitro y resultados de los partidos de liga, contra la BD
// local real. Todo lo que se crea se registra para borrarlo (el árbitro de
// prueba incluido); las ediciones caen antes que equipos y pabellones.

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/partidos/conflictosPartido', () => ({
  conflictosPartidoDeEstaTransaccion: vi.fn().mockResolvedValue(null),
  notificarConflictosPartido: vi.fn(),
}))

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

const FECHA = '2033-11-05'
const SETS_2_0 = [
  { local: 25, visitante: 20 },
  { local: 25, visitante: 22 },
]

let arbitroId: string | null = null
/** Ejecuta `accion` con la sesión de un árbitro de prueba (un solo usuario para todo el fichero). */
async function comoArbitro<T>(accion: () => Promise<T>): Promise<T> {
  if (!arbitroId) arbitroId = limpieza.usuario(await crearPerfilDePrueba(`arbitro-${randomUUID()}@test.local`, { rol: 'arbitro' }))
  const token = await crearSesion(arbitroId)
  return almacenCookiePeticion.run(construirCookieSesion(token), accion)
}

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
    .insert({ nombre: `Temporada de prueba ${randomUUID()}`, fecha_inicio: '2033-09-01', fecha_fin: '2034-06-30', activa: false, cerrada: false })
    .select('id')
    .single()
  if (error || !temporada) throw new Error(`No se pudo crear la temporada de prueba: ${error?.message}`)
  const temporadaId = limpieza.temporada(temporada.id as string)
  const alta = await accionComo('admin', () => guardarEdicionLiga(ligaId, temporadaId, REGLAS_LIGA_POR_DEFECTO))
  if (!alta.ok) throw new Error(alta.error)
  const edicionId = (await conTransaccionPropietario((client) => obtenerCabeceraEdicion(client, ligaId, temporadaId)))!.id

  const equipoId = randomUUID()
  const equipoNombre = `Equipo de prueba ${equipoId}`
  const { error: errorEquipo } = await admin.from('equipos').insert({ id: equipoId, nombre: equipoNombre, temporada_id: temporadaId })
  if (errorEquipo) throw new Error(`No se pudo crear el equipo de prueba: ${errorEquipo.message}`)
  limpieza.equipo(equipoId)
  await accionComo('admin', () => anadirParticipantePropioLiga(edicionId, equipoId))
  await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, null, { nombre: 'Club X 1', clubNombre: 'Club X' }))
  await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, null, { nombre: 'Club Y 1', clubNombre: 'Club Y' }))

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
  return { edicionId, ligaPabellonId: pabs[0].id, propio: por(equipoNombre), x: por('Club X 1'), y: por('Club Y 1') }
}
type Escenario = Awaited<ReturnType<typeof crearEscenario>>

const partidosDe = (edicionId: string) => conTransaccionPropietario((client) => obtenerPartidosLiga(client, edicionId))
const partidoDe = async (e: Escenario, id: string) => (await partidosDe(e.edicionId)).find((p) => p.id === id)!

/** Jornada con un partido `local` - `visitante`; devuelve el id del partido de liga. */
async function programar(e: Escenario, localId: string, visitanteId: string, fecha = FECHA): Promise<string> {
  const r = await accionComo('admin', () =>
    confirmarJornadaLiga(
      e.edicionId,
      { ligaPabellonId: e.ligaPabellonId, equipoIds: [localId, visitanteId], fecha, horaInicio: '10:00', duracionMin: 60, partidosPorEquipo: 1 },
      [{ localId, visitanteId, franja: 0, cancha: 1 }]
    )
  )
  if (!r.ok) throw new Error(r.error)
  const partidos = await partidosDe(e.edicionId)
  return partidos.find((p) => p.localId === localId && p.visitanteId === visitanteId && p.estado !== 'no_jugado')!.id
}

const huella = (ligaPartidoId: string) =>
  conTransaccionPropietario((client) =>
    client
      .query<{ estado: string; evento_estado: string; sets_favor: number | null; sets_contra: number | null; set1_favor: number | null; set1_contra: number | null }>(
        `select p.estado, e.estado as evento_estado, p.sets_favor, p.sets_contra, p.set1_favor, p.set1_contra
           from eventos e join partidos p on p.evento_id = e.id
          where e.liga_partido_id = $1`,
        [ligaPartidoId]
      )
      .then((r) => r.rows)
  )

describe('flujo del árbitro', () => {
  it('empieza el partido, anota sets, finaliza y deja la huella del cuadrante al día', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.propio, e.x)

    expect(await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))).toEqual({ ok: true })
    expect(await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 25, visitante: 20 }, { local: 10, visitante: 8 }]))).toEqual({ ok: true })
    expect(await partidoDe(e, id)).toMatchObject({ estado: 'en_curso', setsLocal: 1, setsVisitante: 0 })
    expect((await huella(id))[0]).toMatchObject({ estado: 'pendiente_programacion', sets_favor: null })

    expect(await comoArbitro(() => finalizarPartidoLiga(id, SETS_2_0))).toEqual({ ok: true })
    expect(await partidoDe(e, id)).toMatchObject({ estado: 'finalizado', setsLocal: 2, setsVisitante: 0, sets: SETS_2_0 })
    // El equipo propio es el local: sus sets son los del local.
    expect((await huella(id))[0]).toMatchObject({ estado: 'finalizado', sets_favor: 2, sets_contra: 0, set1_favor: 25, set1_contra: 20 })
  })

  it('la huella de un equipo propio visitante lleva el marcador desde su lado', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.propio)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    await comoArbitro(() => finalizarPartidoLiga(id, [{ local: 20, visitante: 25 }, { local: 22, visitante: 25 }]))

    expect((await huella(id))[0]).toMatchObject({ estado: 'finalizado', sets_favor: 2, sets_contra: 0, set1_favor: 25, set1_contra: 20 })
  })

  it('rechaza un marcador que no cumple las reglas y no finaliza un partido sin empezar', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)

    expect((await comoArbitro(() => finalizarPartidoLiga(id, SETS_2_0))).ok).toBe(false)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    expect((await comoArbitro(() => finalizarPartidoLiga(id, [{ local: 25, visitante: 24 }, { local: 25, visitante: 20 }]))).ok).toBe(false)
    expect((await comoArbitro(() => finalizarPartidoLiga(id, [{ local: 25, visitante: 20 }]))).ok).toBe(false)
    expect((await partidoDe(e, id)).estado).toBe('en_curso')
  })

  it('un finalizado no se edita: hay que volver a ponerlo en curso', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    await comoArbitro(() => finalizarPartidoLiga(id, SETS_2_0))

    expect((await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 1, visitante: 0 }]))).ok).toBe(false)
    expect((await comoArbitro(() => finalizarPartidoLiga(id, SETS_2_0))).ok).toBe(false)

    expect(await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))).toEqual({ ok: true })
    expect((await partidoDe(e, id)).sets).toEqual(SETS_2_0)
    expect(
      await comoArbitro(() => finalizarPartidoLiga(id, [{ local: 20, visitante: 25 }, { local: 25, visitante: 23 }, { local: 15, visitante: 13 }]))
    ).toEqual({ ok: true })
    expect(await partidoDe(e, id)).toMatchObject({ estado: 'finalizado', setsLocal: 2, setsVisitante: 1 })
  })
})

describe('permisos', () => {
  it('el árbitro no anula un no presentado; el administrador sí', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)

    expect((await comoArbitro(() => noPresentadoLiga(id, 'local', 'anular'))).ok).toBe(false)
    expect((await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'no_jugado'))).ok).toBe(false)
    expect((await partidoDe(e, id)).estado).toBe('pendiente')

    expect(await accionComo('admin', () => noPresentadoLiga(id, 'local', 'anular'))).toEqual({ ok: true })
  })

  it('el director técnico y el administrador también introducen resultados', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    expect(await accionComo('directorTecnico', () => cambiarEstadoPartidoLiga(id, 'en_curso'))).toEqual({ ok: true })
    expect(await accionComo('admin', () => finalizarPartidoLiga(id, SETS_2_0))).toEqual({ ok: true })
  })

  it('un entrenador, una secretaria y un responsable de material no pueden', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    for (const usuario of ['entrenadorPrincipal', 'secretaria', 'responsableMaterial'] as const) {
      expect((await accionComo(usuario, () => cambiarEstadoPartidoLiga(id, 'en_curso'))).ok).toBe(false)
    }
    expect((await partidoDe(e, id)).estado).toBe('pendiente')
  })

  it('rechaza ids y estados mal formados', async () => {
    expect((await comoArbitro(() => cambiarEstadoPartidoLiga('no-es-un-uuid', 'en_curso'))).ok).toBe(false)
    expect((await comoArbitro(() => cambiarEstadoPartidoLiga(randomUUID(), 'inventado'))).ok).toBe(false)
    expect((await accionComo('admin', () => noPresentadoLiga(randomUUID(), 'nadie', 'anular'))).ok).toBe(false)
  })
})

describe('no presentado', () => {
  it('anular: no puntúa, cancela la huella del cuadrante y libera el cruce para otra jornada', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.propio, e.x)

    expect(await accionComo('admin', () => noPresentadoLiga(id, 'visitante', 'anular'))).toEqual({ ok: true })
    expect(await partidoDe(e, id)).toMatchObject({ estado: 'no_jugado', setsLocal: null, setsVisitante: null, ausenteId: e.x })
    expect((await huella(id))[0]).toMatchObject({ estado: 'cancelado', evento_estado: 'cancelado' })

    // El mismo cruce vuelve a poder programarse.
    const otro = await programar(e, e.propio, e.x, '2033-11-12')
    expect(otro).not.toBe(id)
  })

  it('0-2 al ausente: finalizado 25-0, 25-0 a favor del que se presentó', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.propio, e.x)

    expect(await accionComo('admin', () => noPresentadoLiga(id, 'visitante', 'derrota'))).toEqual({ ok: true })
    expect(await partidoDe(e, id)).toMatchObject({
      estado: 'finalizado',
      setsLocal: 2,
      setsVisitante: 0,
      ausenteId: e.x,
      sets: [
        { local: 25, visitante: 0 },
        { local: 25, visitante: 0 },
      ],
    })
    expect((await huella(id))[0]).toMatchObject({ estado: 'finalizado', sets_favor: 2, sets_contra: 0 })
  })

  it('reabrir un anulado lo deja pendiente si su cruce sigue libre, y no si otro partido lo ocupa', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.propio, e.x)
    await accionComo('admin', () => noPresentadoLiga(id, 'visitante', 'anular'))

    expect((await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'pendiente'))).ok).toBe(false)
    expect(await accionComo('admin', () => cambiarEstadoPartidoLiga(id, 'pendiente'))).toEqual({ ok: true })
    expect(await partidoDe(e, id)).toMatchObject({ estado: 'pendiente', ausenteId: null })
    expect((await huella(id))[0]).toMatchObject({ estado: 'pendiente_programacion', evento_estado: 'pendiente' })

    await accionComo('admin', () => noPresentadoLiga(id, 'visitante', 'anular'))
    await programar(e, e.propio, e.x, '2033-11-12')
    const r = await accionComo('admin', () => cambiarEstadoPartidoLiga(id, 'pendiente'))
    expect(r.ok).toBe(false)
  })

  it('corregir un 0-2 por incomparecencia borra el marcador', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await accionComo('admin', () => noPresentadoLiga(id, 'local', 'derrota'))

    expect(await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))).toEqual({ ok: true })
    expect(await partidoDe(e, id)).toMatchObject({ estado: 'en_curso', setsLocal: null, sets: [], ausenteId: null })
  })
})

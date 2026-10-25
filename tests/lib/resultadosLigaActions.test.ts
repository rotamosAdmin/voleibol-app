import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, afterAll } from 'vitest'
import { anadirPabellonDelClubLiga, anadirParticipantePropioLiga, guardarParticipanteExternoLiga } from '@/app/admin/ligas/edicionLigaActions'
import { confirmarJornadaLiga } from '@/app/admin/ligas/jornadasLigaActions'
import { guardarEdicionLiga } from '@/app/admin/ligas/actions'
import { asignarArbitroLiga, guardarArbitrosDelObjetivoLiga, quitarAsignacionArbitroLiga } from '@/app/admin/ligas/arbitrosActions'
import {
  cambiarEstadoPartidoLiga,
  finalizarPartidoLiga,
  finalizarSetLiga,
  guardarMarcadorLiga,
  marcarTiempoMuertoLiga,
  noPresentadoLiga,
  obtenerActaLiga,
  quitarTiempoMuertoLiga,
} from '@/app/arbitro/actions'
import { refresh } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerAsignacionesDeArbitro, obtenerAsignacionesEdicion, obtenerArbitros } from '@/lib/ligas/arbitrosLigaDb'
import { crearSesion } from '@/lib/auth/sesion'
import { obtenerCabeceraEdicion, obtenerParticipantes, obtenerPabellonesLiga } from '@/lib/ligas/edicionLiga'
import { obtenerActaPartido } from '@/lib/ligas/actaPartidoLigaDb'
import { obtenerPartidosLiga } from '@/lib/ligas/partidosLigaVista'
import { REGLAS_LIGA_POR_DEFECTO } from '@/lib/ligas/reglasLiga'
import { accionComo, construirCookieSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #831: rol árbitro y resultados de los partidos de liga, contra la BD
// local real. Todo lo que se crea se registra para borrarlo (el árbitro de
// prueba incluido); las ediciones caen antes que equipos y pabellones.
// Feature #875: el árbitro solo actúa sobre lo que tiene asignado, así que
// cada escenario asigna al árbitro de prueba su edición completa (salvo los
// de «asignaciones», que parten sin asignar).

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

type Arbitro = { usuarioId: string; personaId: string }

async function nuevoArbitro(): Promise<Arbitro> {
  const usuarioId = limpieza.usuario(await crearPerfilDePrueba(`arbitro-${randomUUID()}@test.local`, { rol: 'arbitro' }))
  const { rows } = await conTransaccionPropietario((client) => client.query<{ persona_id: string }>('select persona_id from usuarios where id = $1', [usuarioId]))
  return { usuarioId, personaId: rows[0].persona_id }
}

let arbitroCompartido: Arbitro | null = null
async function arbitroDeLosPartidos(): Promise<Arbitro> {
  return (arbitroCompartido ??= await nuevoArbitro())
}

/** Ejecuta `accion` con la sesión de `arbitro` (por defecto, el árbitro de prueba del fichero). */
async function comoArbitro<T>(accion: () => Promise<T>, arbitro?: Arbitro): Promise<T> {
  const { usuarioId } = arbitro ?? (await arbitroDeLosPartidos())
  const token = await crearSesion(usuarioId)
  return almacenCookiePeticion.run(construirCookieSesion(token), accion)
}

async function crearEscenario({ asignarArbitro = true }: { asignarArbitro?: boolean } = {}) {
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
  if (asignarArbitro) {
    const { personaId } = await arbitroDeLosPartidos()
    const asignada = await accionComo('admin', () => guardarArbitrosDelObjetivoLiga('edicion', edicionId, [personaId]))
    if (!asignada.ok) throw new Error(asignada.error)
  }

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

/** Acta del partido (feature #876), leída sin pasar por los permisos. */
const acta = (id: string) => conTransaccionPropietario((client) => obtenerActaPartido(client, id))

describe('flujo del árbitro', () => {
  it('empieza el partido, anota sets, finaliza y guarda el marcador', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.propio, e.x)

    expect(await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))).toEqual({ ok: true })
    expect(await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 25, visitante: 20 }, { local: 10, visitante: 8 }]))).toEqual({ ok: true })
    expect(await partidoDe(e, id)).toMatchObject({ estado: 'en_curso', setsLocal: 1, setsVisitante: 0 })

    expect(await comoArbitro(() => finalizarPartidoLiga(id, SETS_2_0))).toEqual({ ok: true })
    expect(await partidoDe(e, id)).toMatchObject({ estado: 'finalizado', setsLocal: 2, setsVisitante: 0, sets: SETS_2_0 })
    // El equipo propio es el local: sus sets son los del local.
  })

  it('recarga la pantalla al cambiar de estado o finalizar, pero no con cada punto anotado', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.propio, e.x)

    vi.mocked(refresh).mockClear()
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    expect(refresh).toHaveBeenCalledTimes(1)

    // El modal acumula los toques del + y recarga al cerrarse (ModalResultadoPartidoLiga).
    vi.mocked(refresh).mockClear()
    await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 1, visitante: 0 }]))
    expect(refresh).not.toHaveBeenCalled()

    await comoArbitro(() => finalizarPartidoLiga(id, SETS_2_0))
    expect(refresh).toHaveBeenCalledTimes(1)

    // Un rechazo (el partido ya está finalizado) no recarga.
    vi.mocked(refresh).mockClear()
    expect((await comoArbitro(() => finalizarPartidoLiga(id, SETS_2_0))).ok).toBe(false)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('el partido trae el escudo de cada club: el de Identidad en un equipo propio, el de la liga en uno externo', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.propio, e.x)
    const { rows } = await conTransaccionPropietario((client) => client.query<{ escudo_url: string | null }>('select escudo_url from clubes where id = club_unico_id()'))
    // Los clubs externos del escenario se crean sin escudo.
    expect(await partidoDe(e, id)).toMatchObject({ localEscudoUrl: rows[0].escudo_url, visitanteEscudoUrl: null })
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

  it('un finalizado no se edita: solo el administrador lo vuelve a poner en curso (feature #1019)', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    await comoArbitro(() => finalizarPartidoLiga(id, SETS_2_0))

    expect((await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 1, visitante: 0 }]))).ok).toBe(false)
    expect((await comoArbitro(() => finalizarPartidoLiga(id, SETS_2_0))).ok).toBe(false)

    // Ni el árbitro ni el director técnico lo reabren, y el partido sigue igual.
    for (const intento of [() => comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso')), () => accionComo('directorTecnico', () => cambiarEstadoPartidoLiga(id, 'en_curso'))]) {
      expect(await intento()).toEqual({ ok: false, error: 'El partido está finalizado: solo el administrador puede corregirlo.' })
    }
    expect(await partidoDe(e, id)).toMatchObject({ estado: 'finalizado', sets: SETS_2_0 })
    expect((await acta(id))!.correcciones).toHaveLength(0)

    expect(await accionComo('admin', () => cambiarEstadoPartidoLiga(id, 'en_curso'))).toEqual({ ok: true })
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
  it('anular: no puntúa y libera el cruce para otra jornada', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.propio, e.x)

    expect(await accionComo('admin', () => noPresentadoLiga(id, 'visitante', 'anular'))).toEqual({ ok: true })
    expect(await partidoDe(e, id)).toMatchObject({ estado: 'no_jugado', setsLocal: null, setsVisitante: null, ausenteId: e.x })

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
  })

  it('reabrir un anulado lo deja pendiente si su cruce sigue libre, y no si otro partido lo ocupa', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.propio, e.x)
    await accionComo('admin', () => noPresentadoLiga(id, 'visitante', 'anular'))

    expect((await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'pendiente'))).ok).toBe(false)
    expect(await accionComo('admin', () => cambiarEstadoPartidoLiga(id, 'pendiente'))).toEqual({ ok: true })
    expect(await partidoDe(e, id)).toMatchObject({ estado: 'pendiente', ausenteId: null })

    await accionComo('admin', () => noPresentadoLiga(id, 'visitante', 'anular'))
    await programar(e, e.propio, e.x, '2033-11-12')
    const r = await accionComo('admin', () => cambiarEstadoPartidoLiga(id, 'pendiente'))
    expect(r.ok).toBe(false)
  })

  it('corregir un 0-2 por incomparecencia borra el marcador', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await accionComo('admin', () => noPresentadoLiga(id, 'local', 'derrota'))

    expect(await accionComo('admin', () => cambiarEstadoPartidoLiga(id, 'en_curso'))).toEqual({ ok: true })
    // Reabrir sin marcador que conservar abre el set 1 a 0-0, como al empezar el partido.
    expect(await partidoDe(e, id)).toMatchObject({ estado: 'en_curso', setsLocal: 0, setsVisitante: 0, sets: [{ local: 0, visitante: 0 }], ausenteId: null })
  })
})

describe('acta del partido (feature #876)', () => {
  it('empezar abre el set 1 a 0-0 y guarda la hora y quién arbitra', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    expect(await partidoDe(e, id)).toMatchObject({ inicioEn: null, finEn: null })

    expect(await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))).toEqual({ ok: true })
    const vista = await partidoDe(e, id)
    expect(vista).toMatchObject({ estado: 'en_curso', sets: [{ local: 0, visitante: 0 }], setsLocal: 0, setsVisitante: 0 })
    expect(vista.inicioEn).not.toBeNull()
    const guardada = await acta(id)
    expect(guardada).toMatchObject({ finEn: null, arbitroInicia: expect.any(String), arbitroFinaliza: null, correcciones: [] })
    expect(guardada!.sets).toHaveLength(1)
    expect(guardada!.sets[0].inicioEn).not.toBeNull()
    expect(guardada!.sets[0].finEn).toBeNull()
  })

  it('finalizar set valida las reglas, abre el siguiente y, con ganador, no abre otro', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))

    // Un set sin terminar o sin la diferencia mínima no se puede cerrar.
    expect((await comoArbitro(() => finalizarSetLiga(id, [{ local: 10, visitante: 8 }]))).ok).toBe(false)
    expect((await comoArbitro(() => finalizarSetLiga(id, [{ local: 25, visitante: 24 }]))).ok).toBe(false)
    expect((await partidoDe(e, id)).sets).toEqual([{ local: 0, visitante: 0 }])

    expect(await comoArbitro(() => finalizarSetLiga(id, [{ local: 25, visitante: 20 }]))).toEqual({ ok: true, decidido: false })
    expect(await partidoDe(e, id)).toMatchObject({
      sets: [
        { local: 25, visitante: 20 },
        { local: 0, visitante: 0 },
      ],
      setsLocal: 1,
      setsVisitante: 0,
    })
    let guardada = await acta(id)
    expect(guardada!.sets[0].finEn).not.toBeNull()
    expect(guardada!.sets[1].finEn).toBeNull()
    expect(guardada!.sets[1].inicioEn).not.toBeNull()

    expect(await comoArbitro(() => finalizarSetLiga(id, SETS_2_0))).toEqual({ ok: true, decidido: true })
    expect(await partidoDe(e, id)).toMatchObject({ estado: 'en_curso', sets: SETS_2_0, setsLocal: 2, setsVisitante: 0 })
    guardada = await acta(id)
    expect(guardada!.sets).toHaveLength(2)
    expect(guardada!.sets[1].finEn).not.toBeNull()

    // Con el partido decidido no cabe otro set.
    expect((await comoArbitro(() => finalizarSetLiga(id, [...SETS_2_0, { local: 25, visitante: 10 }]))).ok).toBe(false)
  })

  it('finalizar guarda la hora de fin y no repite al árbitro que ya empezó; otra persona queda anotada', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    await comoArbitro(() => finalizarSetLiga(id, [{ local: 25, visitante: 20 }]))
    await comoArbitro(() => finalizarSetLiga(id, SETS_2_0))
    expect(await comoArbitro(() => finalizarPartidoLiga(id, SETS_2_0))).toEqual({ ok: true })

    const mismo = await acta(id)
    expect((await partidoDe(e, id)).finEn).not.toBeNull()
    expect(mismo!.arbitroFinaliza).toBeNull()
    expect(mismo!.sets.every((s) => s.inicioEn && s.finEn)).toBe(true)

    // Otra persona (el administrador) lo empieza y el árbitro lo finaliza: quedan las dos.
    const otro = await programar(e, e.propio, e.x, '2033-11-12')
    await accionComo('admin', () => cambiarEstadoPartidoLiga(otro, 'en_curso'))
    expect(await comoArbitro(() => finalizarPartidoLiga(otro, SETS_2_0))).toEqual({ ok: true })
    const distintos = await acta(otro)
    expect(distintos!.arbitroInicia).not.toBeNull()
    expect(distintos!.arbitroFinaliza).not.toBeNull()
    expect(distintos!.arbitroFinaliza).not.toBe(distintos!.arbitroInicia)
  })

  it('corregir un finalizado queda anotado en el acta y quita la hora de fin hasta volver a finalizar', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    await comoArbitro(() => finalizarSetLiga(id, [{ local: 25, visitante: 20 }]))
    await comoArbitro(() => finalizarSetLiga(id, SETS_2_0))
    await comoArbitro(() => finalizarPartidoLiga(id, SETS_2_0))
    const antes = (await acta(id))!.inicioEn

    expect(await accionComo('admin', () => cambiarEstadoPartidoLiga(id, 'en_curso'))).toEqual({ ok: true })
    const corregido = await acta(id)
    expect(corregido).toMatchObject({ inicioEn: antes, finEn: null })
    expect(corregido!.sets).toHaveLength(2)
    expect(corregido!.sets[1].finEn).toBeNull()
    expect(corregido!.correcciones).toHaveLength(1)

    await comoArbitro(() => finalizarPartidoLiga(id, SETS_2_0))
    expect((await acta(id))!.correcciones).toHaveLength(1)
    expect((await partidoDe(e, id)).finEn).not.toBeNull()
  })

  it('volver a pendiente borra el acta; un no presentado no deja horas ni árbitros', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    expect(await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'pendiente'))).toEqual({ ok: true })
    expect(await acta(id)).toMatchObject({ inicioEn: null, arbitroInicia: null, sets: [] })

    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    expect(await accionComo('admin', () => noPresentadoLiga(id, 'local', 'derrota'))).toEqual({ ok: true })
    expect(await acta(id)).toMatchObject({ inicioEn: null, finEn: null, arbitroInicia: null })
    expect((await partidoDe(e, id)).ausenteId).toBe(e.x)
  })

  it('el acta guarda cómo se fueron sumando los puntos anotados con el + y el −', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    const guardar = (local: number, visitante: number, origen: string) => comoArbitro(() => guardarMarcadorLiga(id, [{ local, visitante }], origen))

    expect(await guardar(1, 0, 'paso')).toEqual({ ok: true })
    await guardar(1, 1, 'paso')
    await guardar(1, 0, 'paso') // −1 al visitante: corrección
    await guardar(1, 0, 'paso') // sin cambio: no anota nada
    await guardar(12, 5, 'manual')
    await guardar(13, 5, 'manual') // varios escritos seguidos quedan en uno
    await guardar(14, 5, 'paso')
    await guardar(16, 5, 'paso') // un salto de 2 no es un paso: puntos escritos

    const puntos = (await acta(id))!.sets[0].puntos
    expect(puntos.map((p) => [p.tipo, p.local, p.visitante])).toEqual([
      ['punto', 1, 0],
      ['punto', 1, 1],
      ['correccion', 1, 0],
      ['manual', 13, 5],
      ['punto', 14, 5],
      ['manual', 16, 5],
    ])
    expect(puntos.every((p) => !Number.isNaN(Date.parse(p.en)))).toBe(true)
  })

  it('sin punto a punto el acta solo refleja el contaje final del set', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 20, visitante: 15 }], 'manual'))
    expect(await comoArbitro(() => finalizarSetLiga(id, [{ local: 25, visitante: 20 }]))).toEqual({ ok: true, decidido: false })

    const guardada = await acta(id)
    expect(guardada!.sets[0]).toMatchObject({ local: 25, visitante: 20, puntos: [] })
  })

  it('el origen que manda el cliente solo cuenta como paso si el cambio es de un punto; cualquier otro valor es «manual»', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 1, visitante: 0 }], 'paso'))
    await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 5, visitante: 0 }], 'inventado'))
    await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 6, visitante: 0 }]))

    expect((await acta(id))!.sets[0].puntos.map((p) => [p.tipo, p.local])).toEqual([
      ['punto', 1],
      ['manual', 6],
    ])
  })

  it('volver a pendiente o abrir de nuevo el partido borra la evolución de los puntos', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 1, visitante: 0 }], 'paso'))
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'pendiente'))
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    expect((await acta(id))!.sets[0].puntos).toEqual([])
  })

  it('corregir un finalizado conserva la evolución de los puntos', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 1, visitante: 0 }], 'paso'))
    await comoArbitro(() => finalizarSetLiga(id, [{ local: 25, visitante: 20 }]))
    await comoArbitro(() => finalizarSetLiga(id, SETS_2_0))
    await comoArbitro(() => finalizarPartidoLiga(id, SETS_2_0))
    await accionComo('admin', () => cambiarEstadoPartidoLiga(id, 'en_curso'))

    expect((await acta(id))!.sets[0].puntos.length).toBeGreaterThan(0)
  })

  it('el acta solo la lee quien lleva el partido: el árbitro asignado y el organizador', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))

    expect((await comoArbitro(() => obtenerActaLiga(id))).ok).toBe(true)
    expect((await accionComo('admin', () => obtenerActaLiga(id))).ok).toBe(true)

    const sinAsignar = await nuevoArbitro()
    expect((await comoArbitro(() => obtenerActaLiga(id), sinAsignar)).ok).toBe(false)
    expect((await accionComo('entrenadorPrincipal', () => obtenerActaLiga(id))).ok).toBe(false)
    expect((await comoArbitro(() => obtenerActaLiga('no-es-un-uuid'))).ok).toBe(false)
  })

  it('finalizar un set exige los mismos permisos que llevar el partido', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    const sinAsignar = await nuevoArbitro()
    expect((await comoArbitro(() => finalizarSetLiga(id, [{ local: 25, visitante: 20 }]), sinAsignar)).ok).toBe(false)
    expect((await accionComo('secretaria', () => finalizarSetLiga(id, [{ local: 25, visitante: 20 }]))).ok).toBe(false)
  })

  describe('puntos irregulares', () => {
    it('mientras sigue irregular (25-21 tras terminar el set) el acta lo marca', async () => {
      const e = await crearEscenario()
      const id = await programar(e, e.x, e.y)
      await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
      await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 25, visitante: 20 }], 'manual'))
      await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 27, visitante: 20 }], 'paso', true))
      await comoArbitro(() => finalizarSetLiga(id, [{ local: 27, visitante: 20 }], true))
      const set = (await acta(id))!.sets[0]
      expect(set.irregular).toBe(true)
    })

    async function enCurso() {
      const e = await crearEscenario()
      const id = await programar(e, e.x, e.y)
      await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
      return { e, id }
    }

    it('el servidor no guarda un marcador imposible (27-20) ni un punto tras terminar el set sin el aviso aceptado', async () => {
      const { e, id } = await enCurso()
      await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 25, visitante: 20 }], 'manual'))

      const sinAceptar = await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 25, visitante: 21 }], 'paso'))
      expect(sinAceptar).toMatchObject({ ok: false, error: expect.stringMatching(/ya estaba terminado.*son irregulares/) })
      expect((await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 27, visitante: 20 }], 'manual'))).ok).toBe(false)
      expect((await partidoDe(e, id)).sets).toEqual([{ local: 25, visitante: 20 }])

      expect(await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 27, visitante: 20 }], 'manual', true))).toEqual({ ok: true })
      expect((await partidoDe(e, id)).sets).toEqual([{ local: 27, visitante: 20 }])
    })

    it('un marcador posible no necesita aviso: 25-24 y 26-24 se anotan sin aceptar nada', async () => {
      const { id } = await enCurso()
      expect(await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 25, visitante: 24 }], 'manual'))).toEqual({ ok: true })
      expect(await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 26, visitante: 24 }], 'paso'))).toEqual({ ok: true })
    })

    it('terminar un set sin acabar (22-20) o finalizar con él solo se admite con el aviso aceptado, y el acta lo marca como irregular', async () => {
      const { id } = await enCurso()
      expect((await comoArbitro(() => finalizarSetLiga(id, [{ local: 22, visitante: 20 }]))).ok).toBe(false)
      expect(await comoArbitro(() => finalizarSetLiga(id, [{ local: 22, visitante: 20 }], true))).toEqual({ ok: true, decidido: false })
      await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 22, visitante: 20 }, { local: 25, visitante: 20 }], 'manual'))
      expect((await comoArbitro(() => finalizarPartidoLiga(id, [{ local: 22, visitante: 20 }, { local: 25, visitante: 20 }]))).ok).toBe(false)
      expect(await comoArbitro(() => finalizarPartidoLiga(id, [{ local: 22, visitante: 20 }, { local: 25, visitante: 20 }], true))).toEqual({ ok: true })

      const guardada = (await acta(id))!
      expect(guardada.sets.map((s) => s.irregular)).toEqual([true, false])
    })

    it('un empate no se admite ni aceptando el aviso', async () => {
      const { id } = await enCurso()
      expect((await comoArbitro(() => finalizarSetLiga(id, [{ local: 20, visitante: 20 }], true))).ok).toBe(false)
    })

    it('un set irregular que se corrige deja de estar marcado como irregular', async () => {
      const { id } = await enCurso()
      await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 25, visitante: 20 }], 'manual'))
      await comoArbitro(() => guardarMarcadorLiga(id, [{ local: 25, visitante: 21 }], 'paso', true))
      await comoArbitro(() => finalizarSetLiga(id, [{ local: 25, visitante: 20 }]))

      const set = (await acta(id))!.sets[0]
      expect(set.irregular).toBe(false)
      expect(set.puntos.every((p) => !p.irregular)).toBe(true)
    })
  })
})

describe('asignaciones de árbitros (feature #875)', () => {
  const sinAsignar = () => crearEscenario({ asignarArbitro: false })
  const asignar = (nivel: string, objetivoId: string, personaIds: string[]) => accionComo('admin', () => guardarArbitrosDelObjetivoLiga(nivel, objetivoId, personaIds))
  const veLosPartidos = (arbitro: Arbitro) =>
    conTransaccion((client) => obtenerPartidosLiga(client, undefined, { soloAsignados: true }), arbitro.usuarioId).then((ps) => ps.map((p) => p.id))
  const jornadaDe = async (e: Escenario, partidoId: string) =>
    (await conTransaccionPropietario((client) => client.query<{ jornada_id: string }>('select jornada_id from liga_partidos where id = $1', [partidoId]))).rows[0].jornada_id

  it('un árbitro sin asignación no ve ni lleva ningún partido', async () => {
    const e = await sinAsignar()
    const id = await programar(e, e.x, e.y)
    const arbitro = await nuevoArbitro()

    expect(await veLosPartidos(arbitro)).not.toContain(id)
    const r = await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'), arbitro)
    expect(r.ok).toBe(false)
    expect((await partidoDe(e, id)).estado).toBe('pendiente')
  })

  it('la edición completa cubre también las jornadas que se creen después', async () => {
    const e = await sinAsignar()
    const arbitro = await nuevoArbitro()
    expect(await asignar('edicion', e.edicionId, [arbitro.personaId])).toEqual({ ok: true })

    const id = await programar(e, e.x, e.y)
    expect(await veLosPartidos(arbitro)).toContain(id)
    expect(await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'), arbitro)).toEqual({ ok: true })
  })

  it('una jornada cubre solo sus partidos', async () => {
    const e = await sinAsignar()
    const arbitro = await nuevoArbitro()
    const enJornada = await programar(e, e.x, e.y)
    const enOtra = await programar(e, e.propio, e.x, '2033-11-12')
    expect(await asignar('jornada', await jornadaDe(e, enJornada), [arbitro.personaId])).toEqual({ ok: true })

    const ve = await veLosPartidos(arbitro)
    expect(ve).toContain(enJornada)
    expect(ve).not.toContain(enOtra)
    expect((await comoArbitro(() => cambiarEstadoPartidoLiga(enOtra, 'en_curso'), arbitro)).ok).toBe(false)
  })

  it('un partido concreto cubre solo ese partido, y un partido puede tener varios árbitros', async () => {
    const e = await sinAsignar()
    const primero = await nuevoArbitro()
    const segundo = await nuevoArbitro()
    const id = await programar(e, e.x, e.y)
    const otro = await programar(e, e.propio, e.x, '2033-11-12')
    expect(await asignar('partido', id, [primero.personaId, segundo.personaId])).toEqual({ ok: true })

    for (const arbitro of [primero, segundo]) {
      const ve = await veLosPartidos(arbitro)
      expect(ve).toContain(id)
      expect(ve).not.toContain(otro)
    }
    const guardadas = await conTransaccionPropietario((client) => obtenerAsignacionesEdicion(client, e.edicionId))
    expect(guardadas.map((a) => a.personaId).sort()).toEqual([primero.personaId, segundo.personaId].sort())
    expect(guardadas.every((a) => a.nivel === 'partido' && a.partidoId === id)).toBe(true)
  })

  it('guardar los árbitros de un objetivo quita los que sobran sin tocar otros niveles', async () => {
    const e = await sinAsignar()
    const a = await nuevoArbitro()
    const b = await nuevoArbitro()
    const id = await programar(e, e.x, e.y)
    const jornadaId = await jornadaDe(e, id)
    await asignar('edicion', e.edicionId, [a.personaId])
    await asignar('jornada', jornadaId, [a.personaId, b.personaId])

    expect(await asignar('jornada', jornadaId, [b.personaId])).toEqual({ ok: true })
    const guardadas = await conTransaccionPropietario((client) => obtenerAsignacionesEdicion(client, e.edicionId))
    expect(guardadas.filter((x) => x.nivel === 'jornada').map((x) => x.personaId)).toEqual([b.personaId])
    expect(guardadas.filter((x) => x.nivel === 'edicion').map((x) => x.personaId)).toEqual([a.personaId])
  })

  it('desde la ficha: asigna varios partidos, repetir no duplica y se puede quitar', async () => {
    const e = await sinAsignar()
    const arbitro = await nuevoArbitro()
    const uno = await programar(e, e.x, e.y)
    const dos = await programar(e, e.propio, e.x, '2033-11-12')

    expect(await accionComo('admin', () => asignarArbitroLiga(arbitro.personaId, 'partido', [uno, dos]))).toEqual({ ok: true })
    expect(await accionComo('admin', () => asignarArbitroLiga(arbitro.personaId, 'partido', [uno]))).toEqual({ ok: true })
    const asignaciones = await conTransaccionPropietario((client) => obtenerAsignacionesDeArbitro(client, arbitro.personaId))
    expect(asignaciones).toHaveLength(2)
    expect(asignaciones.every((a) => a.nivel === 'partido' && a.partido !== null)).toBe(true)

    expect(await accionComo('admin', () => quitarAsignacionArbitroLiga(asignaciones[0].id))).toEqual({ ok: true })
    expect(await conTransaccionPropietario((client) => obtenerAsignacionesDeArbitro(client, arbitro.personaId))).toHaveLength(1)
  })

  it('solo se asigna a árbitros', async () => {
    const e = await sinAsignar()
    const arbitros = await conTransaccionPropietario((client) => obtenerArbitros(client))
    const noArbitro = limpieza.usuario(await crearPerfilDePrueba(`entrenador-${randomUUID()}@test.local`, { rol: 'entrenador' }))
    const { rows: personas } = await conTransaccionPropietario((client) => client.query<{ persona_id: string }>('select persona_id from usuarios where id = $1', [noArbitro]))

    expect((await asignar('edicion', e.edicionId, [personas[0].persona_id])).ok).toBe(false)
    expect(arbitros.some((a) => a.personaId === personas[0].persona_id)).toBe(false)
  })

  it('solo el administrador y el director técnico asignan', async () => {
    const e = await sinAsignar()
    const arbitro = await nuevoArbitro()
    for (const usuario of ['secretaria', 'entrenadorPrincipal', 'responsableMaterial'] as const) {
      expect((await accionComo(usuario, () => guardarArbitrosDelObjetivoLiga('edicion', e.edicionId, [arbitro.personaId]))).ok).toBe(false)
    }
    expect((await comoArbitro(() => guardarArbitrosDelObjetivoLiga('edicion', e.edicionId, [arbitro.personaId]), arbitro)).ok).toBe(false)
    expect(await accionComo('directorTecnico', () => guardarArbitrosDelObjetivoLiga('edicion', e.edicionId, [arbitro.personaId]))).toEqual({ ok: true })
  })

  it('rechaza entradas mal formadas y objetivos que no existen', async () => {
    const arbitro = await nuevoArbitro()
    expect((await asignar('inventado', randomUUID(), [arbitro.personaId])).ok).toBe(false)
    expect((await asignar('edicion', 'no-es-un-uuid', [arbitro.personaId])).ok).toBe(false)
    expect((await asignar('edicion', randomUUID(), [arbitro.personaId])).ok).toBe(false)
    expect((await accionComo('admin', () => quitarAsignacionArbitroLiga('no-es-un-uuid'))).ok).toBe(false)
  })

  it('una temporada cerrada no admite cambios de asignación', async () => {
    const e = await sinAsignar()
    const arbitro = await nuevoArbitro()
    expect(await asignar('edicion', e.edicionId, [arbitro.personaId])).toEqual({ ok: true })
    await conTransaccionPropietario((client) =>
      client.query('update temporadas set cerrada = true where id = (select temporada_id from liga_ediciones where id = $1)', [e.edicionId])
    )

    expect((await asignar('edicion', e.edicionId, [])).ok).toBe(false)
    const [asignacion] = await conTransaccionPropietario((client) => obtenerAsignacionesDeArbitro(client, arbitro.personaId))
    expect((await accionComo('admin', () => quitarAsignacionArbitroLiga(asignacion.id))).ok).toBe(false)
  })
})

describe('tiempos muertos (feature #1019)', () => {
  const tiemposMuertos = async (id: string) =>
    (await conTransaccionPropietario((client) => client.query('select set_numero, equipo from liga_partidos_tiempos_muertos where partido_id = $1 order by id', [id]))).rows

  it('cada equipo pide hasta el máximo por set de la edición (2 por defecto), y en el set siguiente vuelve a tenerlos', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))

    expect(await comoArbitro(() => marcarTiempoMuertoLiga(id, 1, 'local'))).toEqual({ ok: true, tiemposMuertos: [{ set: 1, equipo: 'local' }] })
    expect((await comoArbitro(() => marcarTiempoMuertoLiga(id, 1, 'local'))).ok).toBe(true)
    expect(await comoArbitro(() => marcarTiempoMuertoLiga(id, 1, 'local'))).toEqual({ ok: false, error: 'Cada equipo puede pedir como mucho 2 tiempos muertos por set.' })
    // El límite es por equipo: el visitante sigue teniendo los suyos.
    expect((await comoArbitro(() => marcarTiempoMuertoLiga(id, 1, 'visitante'))).ok).toBe(true)

    await comoArbitro(() => finalizarSetLiga(id, [{ local: 25, visitante: 20 }]))
    expect((await comoArbitro(() => marcarTiempoMuertoLiga(id, 2, 'local'))).ok).toBe(true)
    expect(await tiemposMuertos(id)).toEqual([
      { set_numero: 1, equipo: 'local' },
      { set_numero: 1, equipo: 'local' },
      { set_numero: 1, equipo: 'visitante' },
      { set_numero: 2, equipo: 'local' },
    ])
    expect((await partidoDe(e, id)).tiemposMuertos).toHaveLength(4)
  })

  it('el máximo es el de la edición: con 0, la liga no admite tiempos muertos', async () => {
    const e = await crearEscenario()
    await conTransaccionPropietario((client) => client.query('update liga_ediciones set tiempos_muertos_set = 0 where id = $1', [e.edicionId]))
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    expect(await comoArbitro(() => marcarTiempoMuertoLiga(id, 1, 'local'))).toEqual({ ok: false, error: 'Esta liga no admite tiempos muertos.' })
  })

  it('quitar borra el último de ese equipo y set, sin dejar rastro en el acta', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    await comoArbitro(() => marcarTiempoMuertoLiga(id, 1, 'local'))
    await comoArbitro(() => marcarTiempoMuertoLiga(id, 1, 'visitante'))

    expect(await comoArbitro(() => quitarTiempoMuertoLiga(id, 1, 'local'))).toEqual({ ok: true, tiemposMuertos: [{ set: 1, equipo: 'visitante' }] })
    expect((await comoArbitro(() => quitarTiempoMuertoLiga(id, 1, 'local'))).ok).toBe(false)
    expect(await tiemposMuertos(id)).toEqual([{ set_numero: 1, equipo: 'visitante' }])
  })

  it('solo en un partido en curso, en un set ya abierto y con un equipo válido', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    expect((await comoArbitro(() => marcarTiempoMuertoLiga(id, 1, 'local'))).ok).toBe(false)

    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    expect((await comoArbitro(() => marcarTiempoMuertoLiga(id, 2, 'local'))).ok).toBe(false)
    expect((await comoArbitro(() => marcarTiempoMuertoLiga(id, 0, 'local'))).ok).toBe(false)
    expect((await comoArbitro(() => marcarTiempoMuertoLiga(id, 1, 'arbitro'))).ok).toBe(false)
    expect((await comoArbitro(() => marcarTiempoMuertoLiga('no-es-un-uuid', 1, 'local'))).ok).toBe(false)

    await comoArbitro(() => finalizarSetLiga(id, [{ local: 25, visitante: 20 }]))
    await comoArbitro(() => finalizarSetLiga(id, SETS_2_0))
    await comoArbitro(() => finalizarPartidoLiga(id, SETS_2_0))
    expect((await comoArbitro(() => marcarTiempoMuertoLiga(id, 1, 'local'))).ok).toBe(false)
    expect(await tiemposMuertos(id)).toEqual([])
  })

  it('un árbitro sin el partido asignado no los anota', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    const otro = await nuevoArbitro()
    expect((await comoArbitro(() => marcarTiempoMuertoLiga(id, 1, 'local'), otro)).ok).toBe(false)
    expect(await tiemposMuertos(id)).toEqual([])
  })

  it('el acta los lleva por set con el equipo y la hora; volver a pendiente los borra', async () => {
    const e = await crearEscenario()
    const id = await programar(e, e.x, e.y)
    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'en_curso'))
    await comoArbitro(() => marcarTiempoMuertoLiga(id, 1, 'visitante'))

    const conTiempo = await acta(id)
    expect(conTiempo!.sets[0].tiemposMuertos).toEqual([{ equipo: 'visitante', en: expect.any(String) }])

    await comoArbitro(() => cambiarEstadoPartidoLiga(id, 'pendiente'))
    expect(await tiemposMuertos(id)).toEqual([])
  })
})

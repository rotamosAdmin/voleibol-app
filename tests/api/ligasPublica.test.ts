import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, afterAll, beforeAll } from 'vitest'
import { anadirPabellonDelClubLiga, guardarParticipanteExternoLiga } from '@/app/admin/ligas/edicionLigaActions'
import { confirmarJornadaLiga } from '@/app/admin/ligas/jornadasLigaActions'
import { guardarEdicionLiga } from '@/app/admin/ligas/actions'
import { cambiarEstadoPartidoLiga, finalizarPartidoLiga, noPresentadoLiga } from '@/app/arbitro/actions'
import { GET as GET_JORNADAS } from '@/app/api/ligas/[liga]/[edicion]/jornadas/route'
import { GET as GET_RESULTADOS } from '@/app/api/ligas/[liga]/[edicion]/resultados/route'
import { GET as GET_CLASIFICACION } from '@/app/api/ligas/[liga]/[edicion]/clasificacion/route'
import { obtenerParticipantes, obtenerPabellonesLiga } from '@/lib/ligas/edicionLiga'
import { obtenerPartidosLiga } from '@/lib/ligas/partidosLigaVista'
import { obtenerActaPublicaLiga } from '@/lib/ligas/actaPublicaLiga'
import { REGLAS_LIGA_POR_DEFECTO } from '@/lib/ligas/reglasLiga'
import { accionComo, peticionSinSesion } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #834: API pública de jornadas, resultados y clasificación de una
// edición de liga, sin sesión y contra la BD local real. Todo lo creado
// (liga, temporada, pabellón) cae con `limpieza.limpiar()`.

vi.mock('@/lib/partidos/conflictosPartido', () => ({
  conflictosPartidoDeEstaTransaccion: vi.fn().mockResolvedValue(null),
  notificarConflictosPartido: vi.fn(),
}))

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

const SETS_2_0 = [
  { local: 25, visitante: 20 },
  { local: 25, visitante: 18 },
]

type Escenario = { ligaId: string; temporadaId: string; finalizado: string; pendiente: string; conEscudo: string }

let e: Escenario

async function programar(edicionId: string, ligaPabellonId: string, localId: string, visitanteId: string, dia: number) {
  const r = await accionComo('admin', () =>
    confirmarJornadaLiga(
      edicionId,
      { ligaPabellonId, equipoIds: [localId, visitanteId], fecha: `2034-11-${String(dia).padStart(2, '0')}`, horaInicio: '10:00', duracionMin: 60, partidosPorEquipo: 1 },
      [{ localId, visitanteId, franja: 0, cancha: 1 }]
    )
  )
  if (!r.ok) throw new Error(r.error)
  const partidos = await conTransaccionPropietario((client) => obtenerPartidosLiga(client, edicionId))
  return partidos.find((p) => p.localId === localId && p.visitanteId === visitanteId)!.id
}

beforeAll(async () => {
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
  const edicionId = (
    await conTransaccionPropietario((client) =>
      client.query<{ id: string }>('select id from liga_ediciones where proveedor_id = $1 and temporada_id = $2', [ligaId, temporadaId])
    )
  ).rows[0].id

  for (const nombre of ['Club A 1', 'Club B 1', 'Club C 1', 'Club D 1']) {
    await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, null, { nombre, clubNombre: nombre.slice(0, 6) }))
  }
  const pabellonId = randomUUID()
  const { error: errorPabellon } = await admin
    .from('pabellones')
    .insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}`, direccion: 'Calle de Prueba 1' })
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
  const [a, b, c, d] = ['Club A 1', 'Club B 1', 'Club C 1', 'Club D 1'].map(por)

  // A-C y B-D finalizados 2-0, A-D sin jugar y C-B anulado.
  const finalizados: string[] = []
  for (const [local, visitante, dia] of [[a, c, 10], [b, d, 11]] as const) {
    const id = await programar(edicionId, pabs[0].id, local, visitante, dia)
    expect(await accionComo('admin', () => cambiarEstadoPartidoLiga(id, 'en_curso'))).toEqual({ ok: true })
    expect(await accionComo('admin', () => finalizarPartidoLiga(id, SETS_2_0))).toEqual({ ok: true })
    finalizados.push(id)
  }
  const pendiente = await programar(edicionId, pabs[0].id, a, d, 12)
  const anulado = await programar(edicionId, pabs[0].id, c, b, 13)
  expect(await accionComo('admin', () => noPresentadoLiga(anulado, 'local', 'anular'))).toEqual({ ok: true })

  // Feature #966: el club de A tiene escudo (URL de Storage, ya absoluta).
  await conTransaccionPropietario((client) =>
    client.query("update liga_clubes set escudo_url = 'https://almacen.example/club/escudo-prueba.png' where id = (select liga_club_id from liga_participantes where id = $1)", [a])
  )

  e = { ligaId, temporadaId, finalizado: finalizados[0], pendiente, conEscudo: a }
})

const params = (liga: string, edicion: string) => Promise.resolve({ liga, edicion })
const pedir = (get: typeof GET_JORNADAS, liga = e.ligaId, edicion = e.temporadaId) =>
  peticionSinSesion((peticion) => get(peticion, { params: params(liga, edicion) }))

describe('API pública de liga', () => {
  it('jornadas: sin sesión, con pabellón y todos los partidos, también el anulado', async () => {
    const r = await pedir(GET_JORNADAS)
    expect(r.status).toBe(200)
    expect(r.headers.get('cache-control')).toMatch(/s-maxage=60/)
    const cuerpo = await r.json()

    expect(cuerpo.reglas).toMatchObject({ setsPartido: 3, puntosSet: 25 })
    expect(cuerpo.jornadas).toHaveLength(4)
    expect(cuerpo.jornadas.map((j: { fecha: string }) => j.fecha)).toEqual(['2034-11-10', '2034-11-11', '2034-11-12', '2034-11-13'])
    expect(cuerpo.jornadas[0].pabellon.direccion).toBe('Calle de Prueba 1')
    const partido = cuerpo.jornadas[0].partidos[0]
    expect(partido).toMatchObject({ hora: '10:00', cancha: 'Pista A', estado: 'finalizado' })
    expect(partido.local.club).toBe('Club A')
    expect(cuerpo.jornadas.map((j: { partidos: { estado: string }[] }) => j.partidos[0].estado)).toEqual([
      'finalizado',
      'finalizado',
      'pendiente',
      'no_jugado',
    ])
    // Feature #966: estado de cada jornada y progreso del calendario (4 equipos, 6 cruces; el anulado libera el suyo).
    expect(cuerpo.jornadas.map((j: { estado: string }) => j.estado)).toEqual(['finalizada', 'finalizada', 'programada', 'finalizada'])
    expect(cuerpo.calendario).toEqual({ crucesTotales: 6, crucesProgramados: 3 })
  })

  it('escudos: URL absoluta en los equipos de los tres endpoints, null sin escudo (feature #966)', async () => {
    const escudoDe = (equipos: { id: string; escudo: string | null }[]) => Object.fromEntries(equipos.map((q) => [q.id, q.escudo]))
    const jornadas = await (await pedir(GET_JORNADAS)).json()
    const resultados = await (await pedir(GET_RESULTADOS)).json()
    const { clasificacion } = await (await pedir(GET_CLASIFICACION)).json()
    const equipos = [
      ...jornadas.jornadas.flatMap((j: { partidos: { local: object; visitante: object }[] }) => j.partidos.flatMap((p) => [p.local, p.visitante])),
      ...resultados.jornadas.flatMap((j: { resultados: { local: object; visitante: object }[] }) => j.resultados.flatMap((p) => [p.local, p.visitante])),
      ...clasificacion.map((f: { equipo: object }) => f.equipo),
    ]
    const escudos = escudoDe(equipos)
    expect(escudos[e.conEscudo]).toBe('https://almacen.example/club/escudo-prueba.png')
    expect(Object.entries(escudos).filter(([id]) => id !== e.conEscudo).every(([, url]) => url === null)).toBe(true)
  })

  it('resultados: cada finalizado enlaza su acta pública, permanente y por id (feature #966)', async () => {
    const cuerpo = await (await pedir(GET_RESULTADOS)).json()
    const resultado = cuerpo.jornadas.flatMap((j: { resultados: { id: string }[] }) => j.resultados).find((p: { id: string }) => p.id === e.finalizado)
    expect(resultado.acta).toMatch(new RegExp(`^https?://[^/]+/liga/acta/${e.finalizado}$`))
    expect(resultado.incomparecencia).toBeNull()
    expect((await (await pedir(GET_RESULTADOS)).json()).jornadas[0].resultados[0].acta).toBe(resultado.acta)
  })

  it('el acta pública es la del partido finalizado, sin datos de personas; de un partido sin terminar o que no existe, nada', async () => {
    const publica = await obtenerActaPublicaLiga(e.finalizado)
    expect(publica?.acta).toMatchObject({ localNombre: 'Club A 1', visitanteNombre: 'Club C 1', sets: [{ local: 25, visitante: 20 }, { local: 25, visitante: 18 }] })
    expect(publica?.acta).not.toHaveProperty('arbitroInicia')
    expect(publica?.acta).not.toHaveProperty('arbitroFinaliza')
    expect(publica?.acta).not.toHaveProperty('correcciones')
    expect(await obtenerActaPublicaLiga(e.pendiente)).toBeNull()
    expect(await obtenerActaPublicaLiga(randomUUID())).toBeNull()
    expect(await obtenerActaPublicaLiga('no-es-un-uuid')).toBeNull()
  })

  it('resultados: solo los finalizados, con los puntos de cada set', async () => {
    const r = await pedir(GET_RESULTADOS)
    expect(r.status).toBe(200)
    const cuerpo = await r.json()

    const conResultado = cuerpo.jornadas.filter((j: { resultados: unknown[] }) => j.resultados.length > 0)
    expect(conResultado).toHaveLength(2)
    expect(conResultado[0].resultados[0]).toMatchObject({ setsLocal: 2, setsVisitante: 0, sets: SETS_2_0 })
    expect(cuerpo.jornadas.flatMap((j: { resultados: unknown[] }) => j.resultados)).toHaveLength(2)
  })

  it('clasificación: empatados con la misma posición y el siguiente dos más atrás', async () => {
    const r = await pedir(GET_CLASIFICACION)
    expect(r.status).toBe(200)
    const { clasificacion } = await r.json()

    expect(clasificacion.map((f: { puntos: number }) => f.puntos)).toEqual([3, 3, 0, 0])
    expect(clasificacion.map((f: { posicion: number }) => f.posicion)).toEqual([1, 1, 3, 3])
    expect(clasificacion[0]).toMatchObject({ jugados: 1, ganados: 1, ganados3: 1, setsFavor: 2, setsContra: 0, puntosFavor: 50, puntosContra: 38 })
    expect(clasificacion[0].equipo).toEqual({ id: expect.any(String), nombre: expect.any(String), club: expect.any(String), escudo: expect.toBeOneOf([expect.any(String), null]) })
  })

  it('no publica datos personales ni campos internos', async () => {
    for (const get of [GET_JORNADAS, GET_RESULTADOS, GET_CLASIFICACION]) {
      const texto = await (await pedir(get)).text()
      // `incomparecencia.ausente` es público a propósito (feature #966); `ausenteId`, no.
      expect(texto).not.toMatch(/arbitro|ausenteId|email|persona|usuario|empatePendiente|participanteId|correcciones/i)
    }
  })

  it('404 si la liga o la edición no existen o no son un uuid', async () => {
    for (const get of [GET_JORNADAS, GET_RESULTADOS, GET_CLASIFICACION]) {
      expect((await pedir(get, randomUUID(), e.temporadaId)).status).toBe(404)
      expect((await pedir(get, e.ligaId, randomUUID())).status).toBe(404)
      expect((await pedir(get, 'no-es-un-uuid', e.temporadaId)).status).toBe(404)
      expect((await pedir(get, e.ligaId, "x'; drop table liga_partidos; --")).status).toBe(404)
    }
  })

  // Techdebt #1039: una edición inexistente pedida en bucle no llega a la base en cada petición.
  it('el 404 se guarda un minuto en la CDN, sin servir lo viejo mientras se revalida', async () => {
    const respuesta = await pedir(GET_JORNADAS, randomUUID(), e.temporadaId)

    expect(respuesta.status).toBe(404)
    expect(respuesta.headers.get('Cache-Control')).toBe('public, s-maxage=60')
  })

  it('una edición sin partidos devuelve las listas vacías, no 404', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ id: string }>(
        `insert into proveedores_competicion (code, nombre, tipo, adaptador, activo, logo_url)
         values ($1, $2, 'liga', 'liga', true, 'http://x/l.png') returning id`,
        [`liga-${randomUUID().slice(0, 8)}`, `Liga vacía ${randomUUID()}`]
      )
    )
    const ligaVacia = limpieza.liga(rows[0].id)
    const alta = await accionComo('admin', () => guardarEdicionLiga(ligaVacia, e.temporadaId, REGLAS_LIGA_POR_DEFECTO))
    expect(alta.ok).toBe(true)

    expect((await (await pedir(GET_JORNADAS, ligaVacia)).json()).jornadas).toEqual([])
    expect((await (await pedir(GET_RESULTADOS, ligaVacia)).json()).jornadas).toEqual([])
    expect((await (await pedir(GET_CLASIFICACION, ligaVacia)).json()).clasificacion).toEqual([])
  })
})

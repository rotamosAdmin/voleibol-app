import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, afterAll } from 'vitest'
import { anadirPabellonDelClubLiga, anadirParticipantePropioLiga, guardarParticipanteExternoLiga } from '@/app/admin/ligas/edicionLigaActions'
import { confirmarJornadaLiga } from '@/app/admin/ligas/jornadasLigaActions'
import { guardarEdicionLiga } from '@/app/admin/ligas/actions'
import { CompetitionService } from '@/lib/competiciones/CompetitionService'
import { LigaAdapter } from '@/lib/competiciones/proveedores/LigaAdapter'
import type { ContextoOrganizador } from '@/lib/competiciones/proveedores/CompetitionProvider'
import { obtenerCabeceraEdicion, obtenerParticipantes } from '@/lib/ligas/edicionLiga'
import { REGLAS_LIGA_POR_DEFECTO } from '@/lib/ligas/reglasLiga'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #833: LigaAdapter lee las tablas de la liga y la sincronización
// normal las vuelca en `partidos`, como las de una federación. Contra la BD
// local real; todo lo que se crea se registra para borrarlo.

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/partidos/conflictosPartido', () => ({
  conflictosPartidoDeEstaTransaccion: vi.fn().mockResolvedValue(null),
  notificarConflictosPartido: vi.fn(),
}))

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

const FECHA = '2033-11-05'

async function crearEquipo(temporadaId: string): Promise<{ id: string; nombre: string }> {
  const id = randomUUID()
  const nombre = `Equipo de prueba ${id}`
  const { error } = await admin.from('equipos').insert({ id, nombre, temporada_id: temporadaId })
  if (error) throw new Error(`No se pudo crear el equipo de prueba: ${error.message}`)
  limpieza.equipo(id)
  return { id, nombre }
}

/** Liga con una edición, dos equipos propios y uno externo, y una jornada: propio 1 – propio 2 (derbi) y propio 1 – externo. */
async function crearEscenario() {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<{ id: string }>(
      `insert into proveedores_competicion (code, nombre, tipo, adaptador, activo, logo_url)
       values ($1, $2, 'liga', 'liga', true, 'http://x/l.png') returning id`,
      [`liga-${randomUUID().slice(0, 8)}`, `Liga de prueba ${randomUUID()}`]
    )
  )
  const ligaId = limpieza.liga(rows[0].id)
  const { data, error } = await admin
    .from('temporadas')
    .insert({ nombre: `Temporada de prueba ${randomUUID()}`, fecha_inicio: '2033-09-01', fecha_fin: '2034-06-30', activa: false, cerrada: false })
    .select('id, nombre')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la temporada de prueba: ${error?.message}`)
  const temporadaId = limpieza.temporada(data.id as string)
  const temporadaNombre = data.nombre as string

  const alta = await accionComo('admin', () => guardarEdicionLiga(ligaId, temporadaId, REGLAS_LIGA_POR_DEFECTO))
  if (!alta.ok) throw new Error(alta.error)
  const edicionId = (await conTransaccionPropietario((client) => obtenerCabeceraEdicion(client, ligaId, temporadaId)))!.id

  const equipo1 = await crearEquipo(temporadaId)
  const equipo2 = await crearEquipo(temporadaId)
  await accionComo('admin', () => anadirParticipantePropioLiga(edicionId, equipo1.id))
  await accionComo('admin', () => anadirParticipantePropioLiga(edicionId, equipo2.id))
  await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, null, { nombre: 'Club X 1', clubNombre: 'Club X' }))

  const pabellonId = randomUUID()
  const { error: errorPabellon } = await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}`, direccion: 'Calle Mayor 1' })
  if (errorPabellon) throw new Error(`No se pudo crear el pabellón de prueba: ${errorPabellon.message}`)
  limpieza.pabellon(pabellonId)
  const { data: cancha, error: errorCancha } = await admin.from('canchas').insert({ pabellon_id: pabellonId, nombre: 'Pista A' }).select('id').single()
  if (errorCancha || !cancha) throw new Error(`No se pudo crear la cancha de prueba: ${errorCancha?.message}`)
  await accionComo('admin', () => anadirPabellonDelClubLiga(edicionId, pabellonId, cancha.id as string, null))
  const { rows: pabs } = await conTransaccionPropietario((client) => client.query<{ id: string }>('select id from liga_pabellones where edicion_id = $1', [edicionId]))

  const lista = await conTransaccionPropietario((client) => obtenerParticipantes(client, edicionId))
  const por = (nombre: string) => lista.find((p) => p.nombre === nombre)!
  const p1 = por(equipo1.nombre)
  const p2 = por(equipo2.nombre)
  const x = por('Club X 1')

  const jornada = await accionComo('admin', () =>
    confirmarJornadaLiga(
      edicionId,
      { ligaPabellonId: pabs[0].id, equipoIds: [p1.id, p2.id, x.id], fecha: FECHA, horaInicio: '10:00', duracionMin: 60, partidosPorEquipo: 2 },
      [
        { localId: p1.id, visitanteId: p2.id, franja: 0, cancha: 1 },
        { localId: x.id, visitanteId: p1.id, franja: 1, cancha: 1 },
      ]
    )
  )
  if (!jornada.ok) throw new Error(jornada.error)

  const contexto: ContextoOrganizador = {
    temporada: { id: temporadaId, nombre: temporadaNombre },
    proveedorNombre: 'Liga de prueba',
    configuracion: { ligaClubId: String(p1.ligaClubId) },
  }
  return { ligaId, temporadaId, temporadaNombre, edicionId, equipo1, equipo2, p1, p2, x, contexto }
}

/** Finaliza a mano un partido de la edición (el flujo del árbitro tiene su propio test). */
async function finalizar(edicionId: string, localId: string, visitanteId: string): Promise<void> {
  await conTransaccionPropietario((client) =>
    client.query(
      `update liga_partidos set estado = 'finalizado', sets_local = 2, sets_visitante = 1,
              set1_local = 25, set1_visitante = 20, set2_local = 20, set2_visitante = 25, set3_local = 15, set3_visitante = 10
        where edicion_id = $1 and local_id = $2 and visitante_id = $3`,
      [edicionId, localId, visitanteId]
    )
  )
}

describe('LigaAdapter', () => {
  it('pide el id del club en la liga como dato del organizador', () => {
    expect(new LigaAdapter().camposConfiguracion).toEqual([expect.objectContaining({ clave: 'ligaClubId', tipo: 'entero', obligatorio: true })])
  })

  it('el catálogo ofrece los equipos del club en las ediciones de la temporada, y solo esos', async () => {
    const e = await crearEscenario()

    const catalogo = await new LigaAdapter(e.contexto).listCompetitions('')

    expect(catalogo.map((c) => c.externalId).sort()).toEqual([e.p1.id, e.p2.id].sort())
    expect(catalogo[0]).toMatchObject({ temporadaExterna: e.temporadaNombre, categoria: null, genero: null })
    expect(catalogo.map((c) => c.grupo)).toEqual([e.equipo1.nombre, e.equipo2.nombre].sort())
  })

  it('sin el id del club configurado, falla diciendo qué falta', async () => {
    const e = await crearEscenario()
    const sinId = { ...e.contexto, configuracion: {} }
    await expect(new LigaAdapter(sinId).listCompetitions('')).rejects.toThrow(/Id del club en la liga/)
  })

  it('los partidos se ven desde el equipo propio; el derbi, con el mismo id de partido en los dos', async () => {
    const e = await crearEscenario()
    const adaptador = new LigaAdapter(e.contexto)

    const delPrimero = await adaptador.getFixtures({ externalId: e.p1.id, temporadaExterna: e.temporadaNombre })
    const delSegundo = await adaptador.getFixtures({ externalId: e.p2.id, temporadaExterna: e.temporadaNombre })

    expect(delPrimero).toHaveLength(2)
    expect(delSegundo).toHaveLength(1)
    const derbiPrimero = delPrimero.find((f) => f.rival === e.equipo2.nombre)!
    expect(derbiPrimero).toMatchObject({ esLocal: true, jornada: '1', clubIdExterno: e.p1.id, rivalClubIdExterno: e.p2.id })
    expect(derbiPrimero.lugar).toContain('Calle Mayor 1')
    expect(delSegundo[0]).toMatchObject({ externalId: derbiPrimero.externalId, rival: e.equipo1.nombre, esLocal: false })
    expect(delPrimero.find((f) => f.rival === 'Club X 1')).toMatchObject({ esLocal: false })
  })

  it('un resultado finalizado llega con sets y puntos desde la perspectiva de cada equipo', async () => {
    const e = await crearEscenario()
    await finalizar(e.edicionId, e.p1.id, e.p2.id)
    const adaptador = new LigaAdapter(e.contexto)

    const local = (await adaptador.getResults({ externalId: e.p1.id, temporadaExterna: '' })).find((r) => r.estado === 'finalizado')!
    const visitante = (await adaptador.getResults({ externalId: e.p2.id, temporadaExterna: '' }))[0]

    expect(local).toMatchObject({ setsFavor: 2, setsContra: 1, detalleSets: [{ favor: 25, contra: 20 }, { favor: 20, contra: 25 }, { favor: 15, contra: 10 }] })
    expect(visitante).toMatchObject({ estado: 'finalizado', setsFavor: 1, setsContra: 2, detalleSets: [{ favor: 20, contra: 25 }, { favor: 25, contra: 20 }, { favor: 10, contra: 15 }] })
  })

  it('un finalizado lleva su acta (feature #877): árbitro, horas, sets y puntos; los pendientes, ninguna', async () => {
    const e = await crearEscenario()
    const personaId = limpieza.persona(randomUUID())
    const apellido = randomUUID()
    const nombreArbitro = `Árbitro ${apellido}`
    await conTransaccionPropietario(async (client) => {
      await client.query('insert into personas (id, nombre_pila, primer_apellido) values ($1, $2, $3)', [personaId, 'Árbitro', apellido])
      await client.query(
        `update liga_partidos set inicio_en = '2033-11-05T09:00:00Z', fin_en = '2033-11-05T10:00:00Z', arbitro_inicia_id = $4
          where edicion_id = $1 and local_id = $2 and visitante_id = $3`,
        [e.edicionId, e.p1.id, e.p2.id, personaId]
      )
    })
    await finalizar(e.edicionId, e.p1.id, e.p2.id)
    await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ id: string }>('select id from liga_partidos where edicion_id = $1 and local_id = $2 and visitante_id = $3', [e.edicionId, e.p1.id, e.p2.id])
      await client.query(
        `insert into liga_partidos_puntos (partido_id, set_numero, tipo, puntos_local, puntos_visitante) values ($1, 1, 'punto', 1, 0), ($1, 1, 'punto', 1, 1)`,
        [rows[0].id]
      )
    })

    const resultados = await new LigaAdapter(e.contexto).getResults({ externalId: e.p1.id, temporadaExterna: '' })

    const finalizado = resultados.find((r) => r.estado === 'finalizado')!
    expect(finalizado.acta).toMatchObject({
      arbitroInicia: nombreArbitro,
      inicioEn: '2033-11-05T09:00:00.000Z',
      finEn: '2033-11-05T10:00:00.000Z',
      localNombre: e.equipo1.nombre,
      visitanteNombre: e.equipo2.nombre,
    })
    expect(finalizado.acta!.sets).toHaveLength(3)
    expect(finalizado.acta!.sets[0].puntos).toHaveLength(2)
    expect(resultados.find((r) => r.estado !== 'finalizado')).not.toHaveProperty('acta')
  })

  it('da todos los partidos de la edición, no solo los del equipo, para los resultados de la jornada (feature #877)', async () => {
    const e = await crearEscenario()
    await finalizar(e.edicionId, e.x.id, e.p1.id)

    const partidos = await new LigaAdapter(e.contexto).getCompetitionMatches({ externalId: e.p2.id, temporadaExterna: '' })

    expect(partidos).toHaveLength(2)
    expect(partidos.every((p) => p.jornada === '1')).toBe(true)
    const ajeno = partidos.find((p) => p.localNombre === 'Club X 1')!
    expect(ajeno).toMatchObject({ visitanteNombre: e.equipo1.nombre, estado: 'finalizado', setsLocal: 2, setsVisitante: 1 })
    expect(ajeno.detalleSets).toEqual([{ local: 25, visitante: 20 }, { local: 20, visitante: 25 }, { local: 15, visitante: 10 }])
    expect(partidos.find((p) => p.localNombre === e.equipo1.nombre)).toMatchObject({ estado: 'confirmado' })
  })

  it('un partido anulado (no jugado) deja de ser un partido del equipo', async () => {
    const e = await crearEscenario()
    await conTransaccionPropietario((client) => client.query(`update liga_partidos set estado = 'no_jugado' where edicion_id = $1 and local_id = $2`, [e.edicionId, e.x.id]))

    const partidos = await new LigaAdapter(e.contexto).getFixtures({ externalId: e.p1.id, temporadaExterna: '' })

    expect(partidos.map((f) => f.rival)).toEqual([e.equipo2.nombre])
  })

  it('la clasificación marca al equipo propio por su participante', async () => {
    const e = await crearEscenario()
    await finalizar(e.edicionId, e.p1.id, e.p2.id)

    const filas = await new LigaAdapter(e.contexto).getStandings({ externalId: e.p2.id, temporadaExterna: '' })

    expect(filas).toHaveLength(3)
    expect(filas.filter((f) => f.esEquipoPropio).map((f) => f.equipoNombre)).toEqual([e.equipo2.nombre])
    expect(filas.find((f) => f.equipoNombre === e.equipo1.nombre)).toMatchObject({ posicion: 1, puntos: 2, partidosJugados: 1 })
  })

  it('un equipo que ya no participa da un error claro', async () => {
    const e = await crearEscenario()
    await expect(new LigaAdapter(e.contexto).getFixtures({ externalId: randomUUID(), temporadaExterna: '' })).rejects.toThrow(/ya no participa/)
  })
})

describe('sincronizar una liga con CompetitionService', () => {
  it('vuelca los partidos de cada equipo (el derbi, en los dos), sin duplicar al repetir, y recoge los resultados', async () => {
    const e = await crearEscenario()
    const ids: Record<string, string> = {}
    for (const [equipo, participante] of [[e.equipo1, e.p1], [e.equipo2, e.p2]] as const) {
      const { rows } = await conTransaccionPropietario((client) =>
        client.query<{ id: string }>(
          `insert into competiciones (equipo_id, proveedor_id, external_id, temporada_externa, sets_por_partido)
           values ($1, $2, $3, $4, 3) returning id`,
          [equipo.id, e.ligaId, participante.id, e.temporadaNombre]
        )
      )
      ids[equipo.id] = limpieza.competicion(rows[0].id)
    }
    const servicio = new CompetitionService(new LigaAdapter(e.contexto))

    expect(await servicio.sincronizarSinSesion(ids[e.equipo1.id])).toEqual({ ok: true })
    expect(await servicio.sincronizarSinSesion(ids[e.equipo2.id])).toEqual({ ok: true })
    await servicio.sincronizarSinSesion(ids[e.equipo1.id])

    const partidosDe = (equipoId: string) =>
      conTransaccionPropietario((client) =>
        client.query<{ external_id: string; origen: string; rival: string }>(
          `select p.external_id, p.origen, p.rival from partidos p join eventos ev on ev.id = p.evento_id where ev.equipo_id = $1`,
          [equipoId]
        )
      ).then((r) => r.rows)
    const primero = await partidosDe(e.equipo1.id)
    const segundo = await partidosDe(e.equipo2.id)
    expect(primero).toHaveLength(2)
    expect(segundo).toHaveLength(1)
    expect(primero.every((p) => p.origen === 'sincronizado')).toBe(true)
    expect(segundo[0].external_id).toBe(primero.find((p) => p.rival === e.equipo2.nombre)!.external_id)

    await finalizar(e.edicionId, e.p1.id, e.p2.id)
    await servicio.sincronizarSinSesion(ids[e.equipo2.id])
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ estado: string; sets_favor: number; sets_contra: number }>(
        `select p.estado, p.sets_favor, p.sets_contra from partidos p join eventos ev on ev.id = p.evento_id where ev.equipo_id = $1`,
        [e.equipo2.id]
      )
    )
    expect(rows[0]).toMatchObject({ estado: 'finalizado', sets_favor: 1, sets_contra: 2 })

    // Feature #877: el acta se guarda con el resultado y desaparece si el partido deja de estar finalizado.
    const actaGuardada = () =>
      conTransaccionPropietario((client) =>
        client.query<{ acta_liga: { localNombre: string; sets: unknown[] } | null }>(
          `select p.acta_liga from partidos p join eventos ev on ev.id = p.evento_id where ev.equipo_id = $1`,
          [e.equipo2.id]
        )
      ).then((r) => r.rows[0].acta_liga)
    expect(await actaGuardada()).toMatchObject({ localNombre: e.equipo1.nombre })
    expect((await actaGuardada())!.sets).toHaveLength(3)
    await conTransaccionPropietario((client) =>
      client.query(`update liga_partidos set estado = 'pendiente', sets_local = null, sets_visitante = null, set1_local = null, set1_visitante = null, set2_local = null, set2_visitante = null, set3_local = null, set3_visitante = null where edicion_id = $1 and local_id = $2 and visitante_id = $3`, [e.edicionId, e.p1.id, e.p2.id])
    )
    await servicio.sincronizarSinSesion(ids[e.equipo2.id])
    expect(await actaGuardada()).toBeNull()
  })
})

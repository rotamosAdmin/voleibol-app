import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { admin, crearPerfilDePrueba, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Feature #587: entrenador responsable de un partido (migración
// 1791021836464_587-entrenador-partido). Cubre, contra la BD real:
// - al_crear_partido_asignar_principal (principal por defecto),
// - al_cambiar_principal_equipo_actualizar_partidos,
// - reasignar_partido() (permisos, deshacer, auditoría),
// - solapes de partidos del mismo responsable (incidencia conflicto_horario
//   abierta/resuelta por los triggers),
// - balones_disponibles_pabellon(), estadisticas_entrenadores() y
//   puede_reportar_incidencia() con partidos reasignados.
//
// Cada test usa entrenadores propios (crearPerfilDePrueba) para que los
// partidos de otros ficheros, que comparten principal@test.local, no
// intervengan en los solapes.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

const CANCHA_SEED_ID = '00000000-0000-0000-0000-000000000002'

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { data, error } = await admin.from('usuarios').select('id').eq('email', USUARIOS_PRUEBA[usuario].email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de prueba "${usuario}": ${error?.message}`)
  return data.id as string
}

async function crearEntrenador(): Promise<string> {
  const id = await crearPerfilDePrueba(`entrenador-587-${randomUUID()}@test.local`, { nombre: `Entrenador 587 ${randomUUID().slice(0, 8)}` })
  return limpieza.usuario(id)
}

async function crearEquipo(opciones: { principalId?: string | null; secundarioId?: string | null } = {}): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('equipos').insert({
    id,
    nombre: `Equipo de prueba ${id}`,
    entrenador_principal_id: opciones.principalId ?? null,
    entrenador_secundario_id: opciones.secundarioId ?? null,
  })
  if (error) throw error
  return limpieza.equipo(id)
}

async function crearPartido(
  equipoId: string,
  fechaHora: string,
  opciones: { entrenadorId?: string | null; estado?: string; canchaId?: string; lugar?: string | null; fechaPorConfirmar?: boolean } = {}
): Promise<string> {
  // Sin `canchaId`, de visitante en un pabellón propio de este partido: el
  // solape solo es conflicto entre lugares distintos (feature #756), así que
  // por defecto cada partido se juega en un sitio diferente.
  const esLocal = opciones.canchaId !== undefined
  const lugar = opciones.lugar !== undefined ? opciones.lugar : esLocal ? null : `Pabellón rival ${randomUUID()}`
  return conTransaccionPropietario(async (client) => {
    const { rows: eventos } = await client.query<{ id: string }>(
      `insert into eventos (tipo, equipo_id, cancha_id, fecha_hora) values ('partido', $1, $2, $3) returning id`,
      [equipoId, opciones.canchaId ?? null, fechaHora]
    )
    const { rows } = await client.query<{ id: string }>(
      `insert into partidos (evento_id, rival, es_local, lugar, entrenador_id, estado, fecha_por_confirmar)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [eventos[0].id, `Rival ${randomUUID()}`, esLocal, lugar, opciones.entrenadorId ?? null, opciones.estado ?? 'confirmado', opciones.fechaPorConfirmar ?? false]
    )
    return rows[0].id
  })
}

async function partido(partidoId: string) {
  return conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ entrenador_id: string | null; entrenador_real_id: string | null }>(
      'select entrenador_id, entrenador_real_id from partidos where id = $1',
      [partidoId]
    )
    return rows[0]
  })
}

async function conflictos(partidoId: string): Promise<string[]> {
  return conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ estado: string }>(
      `select estado from incidencias where partido_id = $1 and tipo = 'conflicto_horario' order by fecha_hora`,
      [partidoId]
    )
    return rows.map((r) => r.estado)
  })
}

async function sql(texto: string, params: unknown[] = []) {
  return conTransaccionPropietario((client) => client.query(texto, params))
}

const FUTURO = '2031-03-08T10:00:00+01:00'
const FUTURO_MAS_1H = '2031-03-08T11:00:00+01:00'
const FUTURO_MAS_2H = '2031-03-08T12:00:00+01:00'

describe('entrenador por defecto de un partido', () => {
  it('un partido nuevo sin entrenador queda asignado al principal del equipo', async () => {
    const principal = await crearEntrenador()
    const equipoId = await crearEquipo({ principalId: principal })

    const partidoId = await crearPartido(equipoId, FUTURO)

    expect((await partido(partidoId)).entrenador_id).toBe(principal)
  })

  it('un entrenador elegido explícitamente se respeta', async () => {
    const principal = await crearEntrenador()
    const otro = await crearEntrenador()
    const equipoId = await crearEquipo({ principalId: principal })

    const partidoId = await crearPartido(equipoId, FUTURO, { entrenadorId: otro })

    expect((await partido(partidoId)).entrenador_id).toBe(otro)
  })

  it('al cambiar el principal, los partidos futuros sin reasignar pasan al nuevo; los reasignados, los pasados y los elegidos a mano no', async () => {
    const principal = await crearEntrenador()
    const nuevoPrincipal = await crearEntrenador()
    const tercero = await crearEntrenador()
    const equipoId = await crearEquipo({ principalId: principal })

    const futuro = await crearPartido(equipoId, FUTURO)
    const futuroReasignado = await crearPartido(equipoId, '2031-04-08T10:00:00+02:00')
    await sql('update partidos set entrenador_real_id = $1 where id = $2', [tercero, futuroReasignado])
    const futuroDeOtro = await crearPartido(equipoId, '2031-05-08T10:00:00+02:00', { entrenadorId: tercero })
    const pasado = await crearPartido(equipoId, '2020-03-08T10:00:00+01:00')
    const finalizado = await crearPartido(equipoId, '2031-06-08T10:00:00+02:00', { estado: 'finalizado' })

    await sql('update equipos set entrenador_principal_id = $1 where id = $2', [nuevoPrincipal, equipoId])

    expect((await partido(futuro)).entrenador_id).toBe(nuevoPrincipal)
    expect((await partido(futuroReasignado)).entrenador_id).toBe(principal)
    expect((await partido(futuroDeOtro)).entrenador_id).toBe(tercero)
    expect((await partido(pasado)).entrenador_id).toBe(principal)
    expect((await partido(finalizado)).entrenador_id).toBe(principal)
  })
})

describe('reasignar_partido', () => {
  it('el segundo entrenador puede reasignarlo a un tercero, queda auditado y se puede deshacer', async () => {
    const principal = await crearEntrenador()
    const segundo = await crearEntrenador()
    const tercero = await crearEntrenador()
    const equipoId = await crearEquipo({ principalId: principal, secundarioId: segundo })
    const partidoId = await crearPartido(equipoId, FUTURO)

    const { error } = await ejecutarComo(segundo, (c) => c.query('select reasignar_partido($1, $2)', [partidoId, tercero]))
    expect(error).toBeNull()
    expect(await partido(partidoId)).toEqual({ entrenador_id: principal, entrenador_real_id: tercero })

    const { rows: historial } = await sql(
      'select equipo_id, entrenador_anterior_id, entrenador_nuevo_id, reasignado_por, sesion_id from historial_reasignaciones where partido_id = $1',
      [partidoId]
    )
    expect(historial).toEqual([
      { equipo_id: equipoId, entrenador_anterior_id: principal, entrenador_nuevo_id: tercero, reasignado_por: segundo, sesion_id: null },
    ])

    // Deshacer (NULL) devuelve el partido al asignado.
    const deshacer = await ejecutarComo(tercero, (c) => c.query('select reasignar_partido($1, null)', [partidoId]))
    expect(deshacer.error).toBeNull()
    expect(await partido(partidoId)).toEqual({ entrenador_id: principal, entrenador_real_id: null })
  })

  it('reasignar al propio asignado equivale a deshacer y no duplica auditoría sin cambio', async () => {
    const principal = await crearEntrenador()
    const equipoId = await crearEquipo({ principalId: principal })
    const partidoId = await crearPartido(equipoId, FUTURO)

    const { error } = await ejecutarComo(principal, (c) => c.query('select reasignar_partido($1, $2)', [partidoId, principal]))
    expect(error).toBeNull()
    expect((await partido(partidoId)).entrenador_real_id).toBeNull()

    const { rows } = await sql('select count(*)::int as total from historial_reasignaciones where partido_id = $1', [partidoId])
    expect(rows[0].total).toBe(0)
  })

  it('un entrenador ajeno no puede reasignarlo', async () => {
    const principal = await crearEntrenador()
    const equipoId = await crearEquipo({ principalId: principal })
    const partidoId = await crearPartido(equipoId, FUTURO)
    const ajeno = await crearEntrenador()

    const { error } = await ejecutarComo(ajeno, (c) => c.query('select reasignar_partido($1, $2)', [partidoId, ajeno]))
    expect(error?.message).toMatch(/permiso/i)
  })

  it('no se puede reasignar un partido cancelado', async () => {
    const principal = await crearEntrenador()
    const tercero = await crearEntrenador()
    const equipoId = await crearEquipo({ principalId: principal })
    const partidoId = await crearPartido(equipoId, FUTURO, { estado: 'cancelado' })

    const { error } = await ejecutarComo(principal, (c) => c.query('select reasignar_partido($1, $2)', [partidoId, tercero]))
    expect(error?.message).toMatch(/cancelado/i)
  })
})

describe('solape de partidos de un mismo entrenador', () => {
  it('dos partidos del mismo responsable a menos de 2 horas abren una incidencia en cada uno', async () => {
    const principal = await crearEntrenador()
    const equipoA = await crearEquipo({ principalId: principal })
    const equipoB = await crearEquipo({ principalId: principal })

    const partidoA = await crearPartido(equipoA, FUTURO)
    expect(await conflictos(partidoA)).toEqual([])

    const partidoB = await crearPartido(equipoB, FUTURO_MAS_1H)

    expect(await conflictos(partidoA)).toEqual(['abierta'])
    expect(await conflictos(partidoB)).toEqual(['abierta'])
  })

  it('la descripción de la incidencia dice qué entrenador es y la fecha y hora de ambos partidos (feature #617)', async () => {
    const nombre = `Entrenador 617 ${randomUUID().slice(0, 8)}`
    const principal = limpieza.usuario(await crearPerfilDePrueba(`entrenador-617-${randomUUID()}@test.local`, { nombre }))
    const equipoA = await crearEquipo({ principalId: principal })
    const equipoB = await crearEquipo({ principalId: principal })

    const partidoA = await crearPartido(equipoA, FUTURO)
    const partidoB = await crearPartido(equipoB, FUTURO_MAS_1H)

    const { rows } = await sql(
      `select i.partido_id, i.descripcion, eq.nombre as equipo, p.rival
         from incidencias i
         join partidos p on p.id = i.partido_id
         join eventos e on e.id = p.evento_id
         join equipos eq on eq.id = e.equipo_id
        where i.partido_id = any($1::uuid[]) and i.tipo = 'conflicto_horario'`,
      [[partidoA, partidoB]]
    )
    const fila = (id: string) => rows.find((r) => r.partido_id === id)

    expect(fila(partidoA).descripcion).toBe(
      `El entrenador ${nombre} lleva este partido el 08/03/2031 a las 10:00 y tiene otro que se solapa con él ` +
        `(franja de 2 horas): ${fila(partidoB).equipo} vs ${fila(partidoB).rival} el 08/03/2031 a las 11:00.`
    )
    expect(fila(partidoB).descripcion).toBe(
      `El entrenador ${nombre} lleva este partido el 08/03/2031 a las 11:00 y tiene otro que se solapa con él ` +
        `(franja de 2 horas): ${fila(partidoA).equipo} vs ${fila(partidoA).rival} el 08/03/2031 a las 10:00.`
    )
  })

  it('con 2 horas exactas entre inicios no hay solape', async () => {
    const principal = await crearEntrenador()
    const equipoA = await crearEquipo({ principalId: principal })
    const equipoB = await crearEquipo({ principalId: principal })

    const partidoA = await crearPartido(equipoA, FUTURO)
    const partidoB = await crearPartido(equipoB, FUTURO_MAS_2H)

    expect(await conflictos(partidoA)).toEqual([])
    expect(await conflictos(partidoB)).toEqual([])
  })

  it('partidos de entrenadores distintos no se solapan entre sí', async () => {
    const equipoA = await crearEquipo({ principalId: await crearEntrenador() })
    const equipoB = await crearEquipo({ principalId: await crearEntrenador() })

    const partidoA = await crearPartido(equipoA, FUTURO)
    await crearPartido(equipoB, FUTURO_MAS_1H)

    expect(await conflictos(partidoA)).toEqual([])
  })

  it('reasignar uno de los dos a un tercero resuelve las incidencias de ambos; deshacerlo las vuelve a abrir', async () => {
    const principal = await crearEntrenador()
    const tercero = await crearEntrenador()
    const equipoA = await crearEquipo({ principalId: principal })
    const equipoB = await crearEquipo({ principalId: principal })
    const partidoA = await crearPartido(equipoA, FUTURO)
    const partidoB = await crearPartido(equipoB, FUTURO_MAS_1H)

    await ejecutarComo(principal, (c) => c.query('select reasignar_partido($1, $2)', [partidoB, tercero]))

    expect(await conflictos(partidoA)).toEqual(['resuelta'])
    expect(await conflictos(partidoB)).toEqual(['resuelta'])

    await ejecutarComo(principal, (c) => c.query('select reasignar_partido($1, null)', [partidoB]))

    expect(await conflictos(partidoA)).toEqual(['resuelta', 'abierta'])
    expect(await conflictos(partidoB)).toEqual(['resuelta', 'abierta'])
  })

  it('reasignar un partido al entrenador de otro partido a la misma hora genera el solape', async () => {
    const principalA = await crearEntrenador()
    const principalB = await crearEntrenador()
    const equipoA = await crearEquipo({ principalId: principalA })
    const equipoB = await crearEquipo({ principalId: principalB })
    const partidoA = await crearPartido(equipoA, FUTURO)
    const partidoB = await crearPartido(equipoB, FUTURO_MAS_1H)

    await ejecutarComo(principalB, (c) => c.query('select reasignar_partido($1, $2)', [partidoB, principalA]))

    expect(await conflictos(partidoA)).toEqual(['abierta'])
    expect(await conflictos(partidoB)).toEqual(['abierta'])
  })

  it('cancelar uno de los dos, o moverlo de hora, resuelve el solape', async () => {
    const principal = await crearEntrenador()
    const equipoA = await crearEquipo({ principalId: principal })
    const equipoB = await crearEquipo({ principalId: principal })
    const partidoA = await crearPartido(equipoA, FUTURO)
    const partidoB = await crearPartido(equipoB, FUTURO_MAS_1H)

    await sql(`update partidos set estado = 'cancelado' where id = $1`, [partidoB])
    expect(await conflictos(partidoA)).toEqual(['resuelta'])
    expect(await conflictos(partidoB)).toEqual(['resuelta'])

    // Vuelve a estar activo → solape otra vez; luego se mueve 3 horas.
    await sql(`update partidos set estado = 'confirmado' where id = $1`, [partidoB])
    expect(await conflictos(partidoA)).toEqual(['resuelta', 'abierta'])

    await sql(
      `update eventos set fecha_hora = $1 where id = (select evento_id from partidos where id = $2)`,
      ['2031-03-08T13:00:00+01:00', partidoB]
    )
    expect(await conflictos(partidoA)).toEqual(['resuelta', 'resuelta'])
    expect(await conflictos(partidoB)).toEqual(['resuelta', 'resuelta'])
  })

  it('borrar uno de los dos resuelve la incidencia del otro', async () => {
    const principal = await crearEntrenador()
    const equipoA = await crearEquipo({ principalId: principal })
    const equipoB = await crearEquipo({ principalId: principal })
    const partidoA = await crearPartido(equipoA, FUTURO)
    const partidoB = await crearPartido(equipoB, FUTURO_MAS_1H)

    await sql('delete from eventos where id = (select evento_id from partidos where id = $1)', [partidoB])

    expect(await conflictos(partidoA)).toEqual(['resuelta'])
  })

  it('no abre incidencias para solapes ya pasados', async () => {
    const principal = await crearEntrenador()
    const equipoA = await crearEquipo({ principalId: principal })
    const equipoB = await crearEquipo({ principalId: principal })
    const partidoA = await crearPartido(equipoA, '2020-03-08T10:00:00+01:00')
    const partidoB = await crearPartido(equipoB, '2020-03-08T11:00:00+01:00')

    expect(await conflictos(partidoA)).toEqual([])
    expect(await conflictos(partidoB)).toEqual([])
  })

  // Feature #689: un partido sincronizado sin programar todavía tiene como
  // fecha la de referencia de su jornada a las 00:00 — no es una hora real.
  const JORNADA_SIN_PROGRAMAR = '2031-03-09T00:00:00+01:00'

  it('dos partidos con fecha por confirmar del mismo responsable en la misma jornada no se solapan', async () => {
    const principal = await crearEntrenador()
    const equipoA = await crearEquipo({ principalId: principal })
    const equipoB = await crearEquipo({ principalId: principal })

    const partidoA = await crearPartido(equipoA, JORNADA_SIN_PROGRAMAR, { estado: 'pendiente_programacion', fechaPorConfirmar: true })
    const partidoB = await crearPartido(equipoB, JORNADA_SIN_PROGRAMAR, { estado: 'pendiente_programacion', fechaPorConfirmar: true })

    expect(await conflictos(partidoA)).toEqual([])
    expect(await conflictos(partidoB)).toEqual([])
  })

  it('al programarse (fecha real y sin la marca, en ese orden como la sincronización) se evalúa su solape real', async () => {
    const principal = await crearEntrenador()
    const equipoA = await crearEquipo({ principalId: principal })
    const equipoB = await crearEquipo({ principalId: principal })
    const partidoA = await crearPartido(equipoA, FUTURO)
    const partidoB = await crearPartido(equipoB, JORNADA_SIN_PROGRAMAR, { estado: 'pendiente_programacion', fechaPorConfirmar: true })

    await sql(`update eventos set fecha_hora = $1 where id = (select evento_id from partidos where id = $2)`, [FUTURO_MAS_1H, partidoB])
    expect(await conflictos(partidoB)).toEqual([])

    await sql('update partidos set fecha_por_confirmar = false where id = $1', [partidoB])
    expect(await conflictos(partidoA)).toEqual(['abierta'])
    expect(await conflictos(partidoB)).toEqual(['abierta'])
  })
})

describe('solape de partidos en el mismo lugar (feature #756)', () => {
  // Pabellón propio con dos canchas, solo para este test.
  async function crearPabellonConDosCanchas(): Promise<{ nombre: string; canchas: [string, string] }> {
    const pabellonId = randomUUID()
    const nombre = `Pabellón 756 ${pabellonId}`
    const { error } = await admin.from('pabellones').insert({ id: pabellonId, nombre })
    if (error) throw error
    limpieza.pabellon(pabellonId)
    const canchas: [string, string] = [randomUUID(), randomUUID()]
    const { error: errorCanchas } = await admin.from('canchas').insert([
      { id: canchas[0], pabellon_id: pabellonId, nombre: 'Pista 1' },
      { id: canchas[1], pabellon_id: pabellonId, nombre: 'Pista 2' },
    ])
    if (errorCanchas) throw errorCanchas
    return { nombre, canchas }
  }

  async function dosEquiposDelMismoEntrenador(): Promise<[string, string]> {
    const principal = await crearEntrenador()
    return [await crearEquipo({ principalId: principal }), await crearEquipo({ principalId: principal })]
  }

  it('dos partidos en canchas del mismo pabellón no abren conflicto', async () => {
    const { canchas } = await crearPabellonConDosCanchas()
    const [equipoA, equipoB] = await dosEquiposDelMismoEntrenador()

    const partidoA = await crearPartido(equipoA, FUTURO, { canchaId: canchas[0] })
    const partidoB = await crearPartido(equipoB, FUTURO_MAS_1H, { canchaId: canchas[1] })

    expect(await conflictos(partidoA)).toEqual([])
    expect(await conflictos(partidoB)).toEqual([])
  })

  it('dos partidos de visitante con el mismo lugar (sin importar tildes, mayúsculas ni espacios) no abren conflicto', async () => {
    const [equipoA, equipoB] = await dosEquiposDelMismoEntrenador()
    const sufijo = randomUUID()

    const partidoA = await crearPartido(equipoA, FUTURO, { lugar: `Polideportivo Municipal ${sufijo}` })
    const partidoB = await crearPartido(equipoB, FUTURO_MAS_1H, { lugar: `  POLIDEPORTIVO   MUNICIPAL ${sufijo.toUpperCase()}` })

    expect(await conflictos(partidoA)).toEqual([])
    expect(await conflictos(partidoB)).toEqual([])
  })

  it('un partido en un pabellón propio y uno sincronizado cuyo lugar es ese pabellón cuentan como el mismo sitio', async () => {
    const { nombre, canchas } = await crearPabellonConDosCanchas()
    const [equipoA, equipoB] = await dosEquiposDelMismoEntrenador()

    const partidoA = await crearPartido(equipoA, FUTURO, { canchaId: canchas[0] })
    const partidoB = await crearPartido(equipoB, FUTURO_MAS_1H, { lugar: nombre.replace('Pabellón', 'PABELLON') })

    expect(await conflictos(partidoA)).toEqual([])
    expect(await conflictos(partidoB)).toEqual([])
  })

  it('si no se sabe dónde se juega uno de los dos, sí hay conflicto', async () => {
    const [equipoA, equipoB] = await dosEquiposDelMismoEntrenador()

    const partidoA = await crearPartido(equipoA, FUTURO, { canchaId: CANCHA_SEED_ID })
    const partidoB = await crearPartido(equipoB, FUTURO_MAS_1H, { lugar: null })

    expect(await conflictos(partidoA)).toEqual(['abierta'])
    expect(await conflictos(partidoB)).toEqual(['abierta'])
  })

  it('cambiar el lugar o la cancha de un partido abre o resuelve el conflicto', async () => {
    const { nombre, canchas } = await crearPabellonConDosCanchas()
    const [equipoA, equipoB] = await dosEquiposDelMismoEntrenador()
    const partidoA = await crearPartido(equipoA, FUTURO, { canchaId: canchas[0] })
    const partidoB = await crearPartido(equipoB, FUTURO_MAS_1H)
    expect(await conflictos(partidoA)).toEqual(['abierta'])

    // El visitante pasa a jugarse en el mismo pabellón → se resuelve.
    await sql('update partidos set lugar = $1 where id = $2', [nombre, partidoB])
    expect(await conflictos(partidoA)).toEqual(['resuelta'])
    expect(await conflictos(partidoB)).toEqual(['resuelta'])

    // El local se muda a una cancha de otro pabellón → vuelve a abrirse.
    await sql('update eventos set cancha_id = $1 where id = (select evento_id from partidos where id = $2)', [CANCHA_SEED_ID, partidoA])
    expect(await conflictos(partidoA)).toEqual(['resuelta', 'abierta'])
    expect(await conflictos(partidoB)).toEqual(['resuelta', 'abierta'])

    // Y vuelve a la otra cancha del mismo pabellón → se resuelve otra vez.
    await sql('update eventos set cancha_id = $1 where id = (select evento_id from partidos where id = $2)', [canchas[1], partidoA])
    expect(await conflictos(partidoA)).toEqual(['resuelta', 'resuelta'])
    expect(await conflictos(partidoB)).toEqual(['resuelta', 'resuelta'])
  })
})

describe('balones_disponibles_pabellon', () => {
  it('suma los balones disponibles de todas las canchas del pabellón para el tipo de balón', async () => {
    const pabellonId = randomUUID()
    const { error } = await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón 587 ${pabellonId}` })
    if (error) throw error
    limpieza.pabellon(pabellonId)
    const { data: canchas, error: errorCanchas } = await admin
      .from('canchas')
      .insert([
        { pabellon_id: pabellonId, nombre: 'Pista 1' },
        { pabellon_id: pabellonId, nombre: 'Pista 2' },
      ])
      .select('id, nombre')
      .order('nombre')
    if (errorCanchas) throw errorCanchas
    const { error: errorBalones } = await admin.from('canchas_balones').insert([
      { cancha_id: canchas![0].id, tipo_balon: 'v4000', cantidad: 10 },
      { cancha_id: canchas![0].id, tipo_balon: 'v5000', cantidad: 1 },
      { cancha_id: canchas![1].id, tipo_balon: 'v4000', cantidad: 15 },
      { cancha_id: canchas![1].id, tipo_balon: 'v5000', cantidad: 2 },
    ])
    if (errorBalones) throw errorBalones

    const { rows } = await sql(
      `select balones_disponibles_pabellon($1, 'v4000') as v4000, balones_disponibles_pabellon($1, 'v5000') as v5000`,
      [pabellonId]
    )
    expect(rows[0]).toEqual({ v4000: 25, v5000: 3 })
  })
})

describe('estadisticas_entrenadores', () => {
  it('cuenta la reasignación de un partido para el entrenador asignado', async () => {
    const principal = await crearEntrenador()
    const tercero = await crearEntrenador()
    const equipoId = await crearEquipo({ principalId: principal })
    const partidoId = await crearPartido(equipoId, FUTURO)
    await ejecutarComo(principal, (c) => c.query('select reasignar_partido($1, $2)', [partidoId, tercero]))

    const adminId = await idDe('admin')
    const { data, error } = await ejecutarComo(adminId, async (c) => {
      const { rows } = await c.query<{ reasignaciones: string }>(
        `select reasignaciones from estadisticas_entrenadores('2031-03-01', '2031-03-31') where entrenador_id = $1`,
        [principal]
      )
      return rows[0]
    })
    expect(error).toBeNull()
    expect(Number(data?.reasignaciones)).toBe(1)
  })
})

describe('puede_reportar_incidencia (partido reasignado)', () => {
  it('quien lleva el partido tras una reasignación puede reportar incidencias sobre él', async () => {
    const principal = await crearEntrenador()
    const tercero = await crearEntrenador()
    const equipoId = await crearEquipo({ principalId: principal })
    const partidoId = await crearPartido(equipoId, FUTURO)
    await ejecutarComo(principal, (c) => c.query('select reasignar_partido($1, $2)', [partidoId, tercero]))

    const { data, error } = await ejecutarComo(tercero, async (c) => {
      const { rows } = await c.query<{ puede: boolean }>('select puede_reportar_incidencia(null, $1) as puede', [partidoId])
      return rows[0].puede
    })
    expect(error).toBeNull()
    expect(data).toBe(true)
  })
})

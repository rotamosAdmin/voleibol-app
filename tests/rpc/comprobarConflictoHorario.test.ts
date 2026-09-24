import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) {
    throw new Error(`No se encontró el perfil de prueba "${usuario}" (${email}): ${error?.message}`)
  }
  return data.id as string
}

// --- Ayudas locales a este fichero -----------------------------------
// (Se repiten, con pequeñas variaciones, en los otros tests de tests/rpc/
// a propósito: cada fichero es autocontenido, como pide la historia.)

/** Pabellón + cancha nuevos, con IDs aleatorios. Este fichero prueba
 *  solapamientos de horario, así que cada test necesita su propia cancha
 *  "limpia" para no chocar con sesiones de otros tests de esta misma
 *  ejecución. */
async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()

  const { error: errorPabellon } = await admin
    .from('pabellones')
    .insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  if (errorPabellon) throw errorPabellon

  const { error: errorCancha } = await admin
    .from('canchas')
    .insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  if (errorCancha) throw errorCancha

  limpieza.pabellon(pabellonId)
  return canchaId
}

/** Equipo de prueba con nombre único (la tabla tiene UNIQUE(nombre)). */
async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  if (error) throw error
  return limpieza.equipo(id)
}

/** Nombre de un equipo, para comprobar el equipo_nombre que devuelve la RPC. */
async function nombreDeEquipo(equipoId: string): Promise<string> {
  const { data, error } = await admin.from('equipos').select('nombre').eq('id', equipoId).single()
  if (error || !data) throw new Error(`No se encontró el equipo ${equipoId}: ${error?.message}`)
  return data.nombre as string
}

// Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
// duracion_minutos viven ahora en eventos, no en sesiones.
async function crearSesionDePrueba(datos: {
  equipoId: string
  canchaId: string
  fechaHora: string
  estado?: string
}): Promise<{ id: string }> {
  const { data: evento, error: errorEvento } = await admin
    .from('eventos')
    .insert({
      tipo: 'entrenamiento',
      equipo_id: datos.equipoId,
      cancha_id: datos.canchaId,
      fecha_hora: datos.fechaHora,
      duracion_minutos: 90,
    })
    .select('id')
    .single()
  if (errorEvento || !evento) throw errorEvento ?? new Error('No se pudo crear el evento de prueba')

  const { data, error } = await admin
    .from('sesiones')
    .insert({ evento_id: evento.id, estado: datos.estado ?? 'pendiente' })
    .select('id')
    .single()
  if (error || !data) throw error ?? new Error('No se pudo crear la sesión de prueba')
  return data
}

/** Partido (issue #345/#348): evento_id propio, no cuelga de "sesiones". */
async function crearPartidoDePrueba(datos: {
  equipoId: string
  canchaId: string | null
  fechaHora: string
  esLocal?: boolean
  estado?: string
}): Promise<{ id: string }> {
  const { data: evento, error: errorEvento } = await admin
    .from('eventos')
    .insert({
      tipo: 'partido',
      equipo_id: datos.equipoId,
      cancha_id: datos.canchaId,
      fecha_hora: datos.fechaHora,
    })
    .select('id')
    .single()
  if (errorEvento || !evento) throw errorEvento ?? new Error('No se pudo crear el evento de partido de prueba')

  const { data, error } = await admin
    .from('partidos')
    .insert({
      evento_id: evento.id,
      rival: `Rival de prueba ${randomUUID()}`,
      es_local: datos.esLocal ?? true,
      estado: datos.estado ?? 'confirmado',
    })
    .select('id')
    .single()
  if (error || !data) throw error ?? new Error('No se pudo crear el partido de prueba')
  return data
}

// --- Tests -------------------------------------------------------------

describe('comprobar_conflicto_horario', () => {
  it('devuelve las sesiones que solapan en esa cancha y franja horaria', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const nombreEquipo = await nombreDeEquipo(equipoId)

    const sesion = await crearSesionDePrueba({ equipoId, canchaId, fechaHora: '2026-06-15T10:00:00.000Z' })

    const { data, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ sesion_id: string; equipo_nombre: string; hora_texto: string }>(
        'select * from comprobar_conflicto_horario($1, $2, $3)',
        [canchaId, '2026-06-15T10:30:00.000Z', 90] // se solapa
      )
      return rows
    })

    expect(error).toBeNull()
    const fila = data?.find((f) => f.sesion_id === sesion!.id)
    expect(fila).toBeDefined()
    expect(fila?.equipo_nombre).toBe(nombreEquipo)
  })

  it('no cuenta las sesiones canceladas como conflicto', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()

    const sesion = await crearSesionDePrueba({ equipoId, canchaId, fechaHora: '2026-06-15T10:00:00.000Z', estado: 'cancelada' })

    const { data, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ sesion_id: string }>(
        'select * from comprobar_conflicto_horario($1, $2, $3)',
        [canchaId, '2026-06-15T10:30:00.000Z', 90]
      )
      return rows
    })

    expect(error).toBeNull()
    expect(data?.some((f) => f.sesion_id === sesion!.id)).toBe(false)
  })

  it('issue #164: sin p_equipo_id, no comprueba conflictos de equipo (comportamiento preexistente, deshacer_cancelacion_ocurrencia() depende de esto)', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const otraCanchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    // Relativa a "ahora" (no una fecha fija): una fecha fija en el pasado
    // acaba entrando, tarde o temprano, en la ventana de más de 60 min de
    // cerrarSesionesVencidas() (issue #32), que la cerraría en mitad de este
    // test si corre en paralelo con tests/lib/cerrarSesionesVencidas.test.ts.
    const inicio = Date.now() + 60 * 60_000

    await crearSesionDePrueba({ equipoId, canchaId: otraCanchaId, fechaHora: new Date(inicio).toISOString() })

    const { data, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query(
        'select * from comprobar_conflicto_horario($1, $2, $3)',
        [canchaId, new Date(inicio + 30 * 60_000).toISOString(), 90]
      )
      return rows
    })

    expect(error).toBeNull()
    expect(data).toEqual([])
  })

  it('issue #164: con p_equipo_id, detecta que el propio equipo ya entrena a la vez en OTRA cancha, con motivo "equipo"', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const otraCanchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const nombreEquipo = await nombreDeEquipo(equipoId)
    const inicio = Date.now() + 60 * 60_000

    await crearSesionDePrueba({ equipoId, canchaId: otraCanchaId, fechaHora: new Date(inicio).toISOString() })

    const { data, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ sesion_id: string; equipo_nombre: string; hora_texto: string; motivo: string }>(
        'select * from comprobar_conflicto_horario($1, $2, $3, $4)',
        [canchaId, new Date(inicio + 30 * 60_000).toISOString(), 90, equipoId]
      )
      return rows
    })

    expect(error).toBeNull()
    expect(data).toHaveLength(1)
    expect(data?.[0]?.equipo_nombre).toBe(nombreEquipo)
    expect(data?.[0]?.motivo).toBe('equipo')
  })

  it('issue #164: con p_equipo_id, el solape en la MISMA cancha sigue devolviendo motivo "cancha", sin duplicar la fila', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const otroEquipoId = await crearEquipoDePrueba()
    const inicio = Date.now() + 60 * 60_000

    await crearSesionDePrueba({ equipoId: otroEquipoId, canchaId, fechaHora: new Date(inicio).toISOString() })

    const { data, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ motivo: string }>(
        'select * from comprobar_conflicto_horario($1, $2, $3, $4)',
        [canchaId, new Date(inicio + 30 * 60_000).toISOString(), 90, equipoId]
      )
      return rows
    })

    expect(error).toBeNull()
    expect(data).toHaveLength(1)
    expect(data?.[0]?.motivo).toBe('cancha')
  })

  it('detecta conflicto contra un horario planificado vigente cuya sesión de esa ocurrencia no se ha generado todavía (rama cancha, sin p_equipo_id)', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const nombreEquipo = await nombreDeEquipo(equipoId)

    // Lunes (dia_semana=1), 10:00-11:30 hora de Madrid == 08:00-09:30 UTC en
    // junio (verano, UTC+2). Ninguna sesión generada todavía para esta ocurrencia.
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: 1,
      hora_inicio: '10:00:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })

    const { data, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ sesion_id: string | null; equipo_nombre: string; motivo: string }>(
        'select * from comprobar_conflicto_horario($1, $2, $3)',
        [canchaId, '2026-06-15T08:30:00.000Z', 90] // 2026-06-15 es lunes
      )
      return rows
    })

    expect(error).toBeNull()
    expect(data).toHaveLength(1)
    expect(data?.[0]?.sesion_id).toBeNull()
    expect(data?.[0]?.equipo_nombre).toBe(nombreEquipo)
    expect(data?.[0]?.motivo).toBe('cancha')
  })

  it('issue #164: con p_equipo_id, detecta que el propio equipo ya tiene un horario planificado vigente sin generar todavía en OTRA cancha, con motivo "equipo"', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const otraCanchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const nombreEquipo = await nombreDeEquipo(equipoId)

    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: otraCanchaId,
      dia_semana: 1,
      hora_inicio: '10:00:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })

    const { data, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ sesion_id: string | null; equipo_nombre: string; motivo: string }>(
        'select * from comprobar_conflicto_horario($1, $2, $3, $4)',
        [canchaId, '2026-06-15T08:30:00.000Z', 90, equipoId]
      )
      return rows
    })

    expect(error).toBeNull()
    expect(data).toHaveLength(1)
    expect(data?.[0]?.sesion_id).toBeNull()
    expect(data?.[0]?.equipo_nombre).toBe(nombreEquipo)
    expect(data?.[0]?.motivo).toBe('equipo')
  })

  it('issue #416: a diferencia del trigger comprobar_conflicto_al_generar_sesion(), NO excluye un par de horarios fusionados entre sí (comportamiento intencional: aquí es un aviso interactivo antes de una acción del usuario, no generación automática silenciosa)', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const otraCanchaId = await crearCanchaDePrueba()
    const terceraCanchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const nombreEquipo = await nombreDeEquipo(equipoId)

    const horarioId = randomUUID()
    const { error: errorHorario } = await admin.from('horarios_planificados').insert({
      id: horarioId,
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: 1,
      hora_inicio: '10:00:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })
    expect(errorHorario).toBeNull()

    const otroHorarioId = randomUUID()
    const { error: errorOtroHorario } = await admin.from('horarios_planificados').insert({
      id: otroHorarioId,
      equipo_id: equipoId,
      cancha_id: otraCanchaId,
      dia_semana: 1,
      hora_inicio: '10:00:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })
    expect(errorOtroHorario).toBeNull()

    // Fusión en ambos sentidos, igual que lib/db/fusionHorarios.ts.
    await admin.from('horarios_planificados').update({ fusionado_con_id: otroHorarioId }).eq('id', horarioId)
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioId }).eq('id', otroHorarioId)

    // Se comprueba disponibilidad para el equipo en una TERCERA cancha, a la
    // misma hora del par fusionado — como haría la pantalla de "crear
    // puntual" o de partidos antes de guardar.
    const { data, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ equipo_nombre: string; motivo: string }>(
        'select * from comprobar_conflicto_horario($1, $2, $3, $4)',
        [terceraCanchaId, '2026-06-15T08:30:00.000Z', 90, equipoId]
      )
      return rows
    })

    expect(error).toBeNull()
    // Las dos mitades del par fusionado aparecen, cada una por separado,
    // como conflicto "equipo" — sin deduplicar entre sí pese a la fusión.
    expect(data).toHaveLength(2)
    expect(data?.every((f) => f.motivo === 'equipo' && f.equipo_nombre === nombreEquipo)).toBe(true)
  })

  it('hora_texto está en horario de Madrid, no en UTC (regresión del desfase de 2h en verano)', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()

    // 2026-07-15T17:00:00Z equivale a las 19:00 en Madrid (horario de
    // verano, UTC+2). Si el bug reapareciera, hora_texto volvería a dar "17:00".
    await crearSesionDePrueba({ equipoId, canchaId, fechaHora: '2026-07-15T17:00:00.000Z' })

    const { data, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ hora_texto: string }>(
        'select * from comprobar_conflicto_horario($1, $2, $3)',
        [canchaId, '2026-07-15T17:00:00.000Z', 90]
      )
      return rows
    })

    expect(error).toBeNull()
    expect(data?.[0]?.hora_texto).toBe('19:00')
  })
})

describe('comprobar_conflicto_horario — partidos (issue #348)', () => {
  it('un partido local ya programado en esa cancha cuenta como conflicto, motivo "cancha"', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const nombreEquipo = await nombreDeEquipo(equipoId)

    const partido = await crearPartidoDePrueba({ equipoId, canchaId, fechaHora: '2026-06-15T10:00:00.000Z' })

    const { data, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ sesion_id: string; equipo_nombre: string; motivo: string }>(
        'select * from comprobar_conflicto_horario($1, $2, $3)',
        [canchaId, '2026-06-15T10:30:00.000Z', 90] // se solapa
      )
      return rows
    })

    expect(error).toBeNull()
    const fila = data?.find((f) => f.sesion_id === partido.id)
    expect(fila).toBeDefined()
    expect(fila?.equipo_nombre).toBe(nombreEquipo)
    expect(fila?.motivo).toBe('cancha')
  })

  it('no cuenta un partido cancelado como conflicto', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()

    const partido = await crearPartidoDePrueba({
      equipoId,
      canchaId,
      fechaHora: '2026-06-15T10:00:00.000Z',
      estado: 'cancelado',
    })

    const { data, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ sesion_id: string }>(
        'select * from comprobar_conflicto_horario($1, $2, $3)',
        [canchaId, '2026-06-15T10:30:00.000Z', 90]
      )
      return rows
    })

    expect(error).toBeNull()
    expect(data?.some((f) => f.sesion_id === partido.id)).toBe(false)
  })

  it('con p_equipo_id, detecta que el propio equipo ya tiene un partido a la vez en OTRA cancha, con motivo "equipo"', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const otraCanchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const nombreEquipo = await nombreDeEquipo(equipoId)
    const inicio = Date.now() + 60 * 60_000

    await crearPartidoDePrueba({ equipoId, canchaId: otraCanchaId, fechaHora: new Date(inicio).toISOString() })

    const { data, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ equipo_nombre: string; motivo: string }>(
        'select * from comprobar_conflicto_horario($1, $2, $3, $4)',
        [canchaId, new Date(inicio + 30 * 60_000).toISOString(), 90, equipoId]
      )
      return rows
    })

    expect(error).toBeNull()
    expect(data).toHaveLength(1)
    expect(data?.[0]?.equipo_nombre).toBe(nombreEquipo)
    expect(data?.[0]?.motivo).toBe('equipo')
  })

  it('con p_equipo_id, un partido de VISITANTE del propio equipo (sin cancha_id) también cuenta como conflicto "equipo"', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const nombreEquipo = await nombreDeEquipo(equipoId)
    const inicio = Date.now() + 60 * 60_000

    await crearPartidoDePrueba({
      equipoId,
      canchaId: null,
      fechaHora: new Date(inicio).toISOString(),
      esLocal: false,
    })

    const { data, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ equipo_nombre: string; motivo: string }>(
        'select * from comprobar_conflicto_horario($1, $2, $3, $4)',
        [canchaId, new Date(inicio + 30 * 60_000).toISOString(), 90, equipoId]
      )
      return rows
    })

    expect(error).toBeNull()
    expect(data).toHaveLength(1)
    expect(data?.[0]?.equipo_nombre).toBe(nombreEquipo)
    expect(data?.[0]?.motivo).toBe('equipo')
  })
})

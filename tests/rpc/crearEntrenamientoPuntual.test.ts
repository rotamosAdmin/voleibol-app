import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { relacionUna } from '../setup/relacionUna'

// --- Ayudas locales a este fichero -----------------------------------
// (Se repiten, con pequeñas variaciones, en los otros tests de tests/rpc/
// a propósito: cada fichero es autocontenido, como pide la historia.)

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

/** Id de perfil (= id de auth.users) de un usuario de prueba, buscado por
 *  su email con el cliente admin (salta RLS). */
async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) {
    throw new Error(`No se encontró el perfil de prueba "${usuario}" (${email}): ${error?.message}`)
  }
  return data.id as string
}

/** Pabellón + cancha nuevos, con IDs aleatorios. Este fichero prueba
 *  solapamientos de horario, así que cada test necesita su propia cancha
 *  "limpia" para no chocar con sesiones de otros tests de esta misma
 *  ejecución (que comparten la cancha fija de seed.sql si la usaran). */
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

// --- Tests -------------------------------------------------------------

describe('crear_entrenamiento_puntual', () => {
  it('un entrenador autenticado crea un puntual válido, quedando asignado a sí mismo', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const principalId = await idDe('entrenadorPrincipal')

    const { data: sesionId, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        'select crear_entrenamiento_puntual($1, $2, $3, $4) as id',
        [equipoId, canchaId, '2026-06-15T10:00:00.000Z', 5]
      )
      return rows[0].id
    })

    expect(error).toBeNull()
    expect(typeof sesionId).toBe('string')

    // Issue #325 (Fase 3, contract): equipo_id/cancha_id viven ahora en eventos.
    const { data: sesion } = await admin
      .from('sesiones')
      .select('entrenador_asignado_id, entrenador_real_id, estado, eventos(equipo_id, cancha_id)')
      .eq('id', sesionId as string)
      .single()

    expect(sesion?.entrenador_asignado_id).toBe(principalId)
    expect(sesion?.entrenador_real_id).toBe(principalId)
    expect(relacionUna<{ equipo_id: string | null }>(sesion?.eventos)?.equipo_id).toBe(equipoId)
    expect(relacionUna<{ cancha_id: string | null }>(sesion?.eventos)?.cancha_id).toBe(canchaId)
    expect(sesion?.estado).toBe('pendiente')
  })

  it('si hay solapamiento con otra sesión en la misma cancha, marca conflicto_aviso en ambas y crea una incidencia — sin bloquear la creación', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoExistente = await crearEquipoDePrueba()
    const equipoNuevo = await crearEquipoDePrueba()

    // Sesión ya existente: 10:00–11:30 (90 min por defecto). Issue #325
    // (Fase 3, contract): equipo_id/cancha_id/fecha_hora/duracion_minutos
    // viven ahora en eventos, no en sesiones.
    const { data: eventoExistente } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoExistente,
        cancha_id: canchaId,
        fecha_hora: '2026-06-15T10:00:00.000Z',
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    const { data: sesionExistente } = await admin
      .from('sesiones')
      .insert({ evento_id: eventoExistente!.id, estado: 'pendiente' })
      .select('id')
      .single()

    const { data: sesionNuevaId, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        'select crear_entrenamiento_puntual($1, $2, $3, $4) as id',
        [equipoNuevo, canchaId, '2026-06-15T10:30:00.000Z', 5] // se solapa con la anterior
      )
      return rows[0].id
    })

    // El aviso es "blando": la creación nunca se bloquea, aunque haya conflicto.
    expect(error).toBeNull()
    expect(typeof sesionNuevaId).toBe('string')

    // Issue #325 (Fase 3, contract): conflicto_aviso vive ahora en eventos.
    const { data: existente } = await admin
      .from('sesiones')
      .select('eventos(conflicto_aviso)')
      .eq('id', sesionExistente!.id)
      .single()
    const { data: nueva } = await admin
      .from('sesiones')
      .select('eventos(conflicto_aviso)')
      .eq('id', sesionNuevaId as string)
      .single()

    expect(relacionUna<{ conflicto_aviso: string | null }>(existente?.eventos)?.conflicto_aviso).not.toBeNull()
    expect(relacionUna<{ conflicto_aviso: string | null }>(nueva?.eventos)?.conflicto_aviso).not.toBeNull()

    const { data: incidencias } = await admin
      .from('incidencias')
      .select('operacion_id, tipo, estado')
      .eq('sesion_id', sesionNuevaId as string)

    expect(
      incidencias?.some((i) => i.tipo === 'conflicto_horario' && i.estado === 'abierta')
    ).toBe(true)

    // Techdebt #332: crear_entrenamiento_puntual() inserta en "incidencias"
    // sin tocar — es crear_operacion_para_incidencia() quien sincroniza.
    const operacionId = incidencias?.find((i) => i.tipo === 'conflicto_horario')?.operacion_id
    const { data: operacion } = await admin.from('operaciones').select('tipo, estado, sesion_id').eq('id', operacionId).single()
    expect(operacion?.tipo).toBe('incidencia')
    expect(operacion?.estado).toBe('abierta')
    expect(operacion?.sesion_id).toBe(sesionNuevaId)
  })

  it('detecta conflicto contra un horario recurrente vigente aunque su sesión de ese día no se haya generado todavía', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoHorario = await crearEquipoDePrueba()
    const equipoNuevo = await crearEquipoDePrueba()

    // Horario recurrente vigente los lunes (dia_semana=1), 10:00–11:30 hora
    // de Madrid — en junio (verano, UTC+2) eso es 08:00–09:30 UTC. Ninguna
    // sesión generada todavía para esta ocurrencia.
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoHorario,
      cancha_id: canchaId,
      dia_semana: 1,
      hora_inicio: '10:00:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })

    // 2026-06-15 es lunes. 08:30 UTC cae dentro de la franja del horario (08:00–09:30 UTC).
    const { data: sesionId, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        'select crear_entrenamiento_puntual($1, $2, $3, $4) as id',
        [equipoNuevo, canchaId, '2026-06-15T08:30:00.000Z', 5]
      )
      return rows[0].id
    })

    expect(error).toBeNull()

    // Issue #325 (Fase 3, contract): conflicto_aviso vive ahora en eventos.
    const { data: nueva } = await admin
      .from('sesiones')
      .select('eventos(conflicto_aviso)')
      .eq('id', sesionId as string)
      .single()

    expect(relacionUna<{ conflicto_aviso: string | null }>(nueva?.eventos)?.conflicto_aviso).not.toBeNull()
  })

  it('issue #164: si el propio equipo ya tiene otra sesión a la vez en OTRA cancha, marca conflicto_aviso en ambas y crea incidencia — sin bloquear', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const otraCanchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    // Relativa a "ahora" (no una fecha fija): una fecha fija en el pasado
    // acaba entrando, tarde o temprano, en la ventana de más de 60 min de
    // cerrarSesionesVencidas() (issue #32), que la cerraría en mitad de este
    // test si corre en paralelo con tests/lib/cerrarSesionesVencidas.test.ts.
    const inicio = Date.now() + 60 * 60_000

    // Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
    // duracion_minutos viven ahora en eventos, no en sesiones.
    const { data: eventoExistente } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: otraCanchaId,
        fecha_hora: new Date(inicio).toISOString(),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    const { data: sesionExistente } = await admin
      .from('sesiones')
      .insert({ evento_id: eventoExistente!.id, estado: 'pendiente' })
      .select('id')
      .single()

    const { data: sesionNuevaId, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        'select crear_entrenamiento_puntual($1, $2, $3, $4) as id',
        [equipoId, canchaId, new Date(inicio + 30 * 60_000).toISOString(), 5] // se solapa, misma cancha NO
      )
      return rows[0].id
    })

    // El aviso es "blando": la creación nunca se bloquea, aunque el equipo
    // ya entrene a la vez en otra cancha.
    expect(error).toBeNull()
    expect(typeof sesionNuevaId).toBe('string')

    // Issue #325 (Fase 3, contract): conflicto_aviso vive ahora en eventos.
    const { data: existente } = await admin
      .from('sesiones')
      .select('eventos(conflicto_aviso)')
      .eq('id', sesionExistente!.id)
      .single()
    expect(relacionUna<{ conflicto_aviso: string | null }>(existente?.eventos)?.conflicto_aviso).toContain('otra cancha')

    const { data: nueva } = await admin
      .from('sesiones')
      .select('eventos(conflicto_aviso)')
      .eq('id', sesionNuevaId as string)
      .single()
    expect(relacionUna<{ conflicto_aviso: string | null }>(nueva?.eventos)?.conflicto_aviso).not.toBeNull()

    const { data: incidencias } = await admin
      .from('incidencias')
      .select('tipo, estado')
      .eq('sesion_id', sesionNuevaId as string)
    expect(
      incidencias?.some((i) => i.tipo === 'conflicto_horario' && i.estado === 'abierta')
    ).toBe(true)
  })

  it('techdebt #897: dos altas simultáneas en la misma cancha y franja — la segunda espera a que se confirme la primera y queda con su aviso e incidencia', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoPrimero = await crearEquipoDePrueba()
    const equipoSegundo = await crearEquipoDePrueba()
    const fechaHora = '2026-06-15T10:00:00.000Z'

    let avisarPrimeraCreada!: () => void
    const primeraCreada = new Promise<void>((resolver) => (avisarPrimeraCreada = resolver))
    let liberarPrimera!: () => void
    const primeraPuedeConfirmar = new Promise<void>((resolver) => (liberarPrimera = resolver))

    // La primera crea su puntual y se queda sin confirmar hasta que el test la suelte.
    const primera = ejecutarComo(principalId, async (client) => {
      try {
        const { rows } = await client.query<{ id: string }>('select crear_entrenamiento_puntual($1, $2, $3, $4) as id', [
          equipoPrimero,
          canchaId,
          fechaHora,
          5,
        ])
        return rows[0].id
      } finally {
        avisarPrimeraCreada()
        await primeraPuedeConfirmar
      }
    })
    await primeraCreada

    const segunda = ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ id: string }>('select crear_entrenamiento_puntual($1, $2, $3, $4) as id', [
        equipoSegundo,
        canchaId,
        fechaHora,
        5,
      ])
      return rows[0].id
    })

    // Sin el bloqueo por cancha, la segunda terminaría ya, sin ver a la primera.
    // La primera se suelta siempre, aunque falle la aserción: si no, su
    // transacción quedaría abierta y bloquearía la limpieza.
    let estadoSegunda: string
    try {
      estadoSegunda = await Promise.race([
        segunda.then(() => 'terminada'),
        new Promise<string>((resolver) => setTimeout(() => resolver('esperando'), 500)),
      ])
    } finally {
      liberarPrimera()
    }
    const [resultadoPrimera, resultadoSegunda] = await Promise.all([primera, segunda])
    expect(estadoSegunda).toBe('esperando')
    expect(resultadoPrimera.error).toBeNull()
    expect(resultadoSegunda.error).toBeNull()

    const { data: sesiones } = await admin
      .from('sesiones')
      .select('id, eventos(conflicto_aviso)')
      .in('id', [resultadoPrimera.data as string, resultadoSegunda.data as string])
    expect(sesiones).toHaveLength(2)
    for (const sesion of sesiones ?? []) {
      expect(relacionUna<{ conflicto_aviso: string | null }>(sesion.eventos)?.conflicto_aviso).not.toBeNull()
    }

    const { data: incidencias } = await admin
      .from('incidencias')
      .select('tipo, estado')
      .eq('sesion_id', resultadoSegunda.data as string)
    expect(incidencias?.some((i) => i.tipo === 'conflicto_horario' && i.estado === 'abierta')).toBe(true)
  })

  it('no genera aviso si esa ocurrencia del horario recurrente ya estaba cancelada de antemano', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoHorario = await crearEquipoDePrueba()
    const equipoNuevo = await crearEquipoDePrueba()

    const { data: horario } = await admin
      .from('horarios_planificados')
      .insert({
        equipo_id: equipoHorario,
        cancha_id: canchaId,
        dia_semana: 1,
        hora_inicio: '10:00:00',
        duracion_minutos: 90,
        vigente_desde: '2020-01-01',
      })
      .select('id')
      .single()

    // Se cancela de antemano la ocurrencia del lunes 2026-06-15.
    await admin.from('horarios_ocurrencias_canceladas').insert({
      horario_planificado_id: horario!.id,
      fecha: '2026-06-15',
      motivo: 'ausencia_entrenador',
    })

    const { data: sesionId, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        'select crear_entrenamiento_puntual($1, $2, $3, $4) as id',
        [equipoNuevo, canchaId, '2026-06-15T08:30:00.000Z', 5]
      )
      return rows[0].id
    })

    expect(error).toBeNull()

    // Issue #325 (Fase 3, contract): conflicto_aviso vive ahora en eventos.
    const { data: nueva } = await admin
      .from('sesiones')
      .select('eventos(conflicto_aviso)')
      .eq('id', sesionId as string)
      .single()

    expect(relacionUna<{ conflicto_aviso: string | null }>(nueva?.eventos)?.conflicto_aviso).toBeNull()
  })

  it('issue #416: a diferencia del trigger comprobar_conflicto_al_generar_sesion(), NO excluye un par de horarios fusionados entre sí — el aviso salta igual (comportamiento intencional: el entrenador puede no saber que ya tiene un horario ahí, o querer fusionar canchas también para el puntual)', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const otraCanchaId = await crearCanchaDePrueba()
    const terceraCanchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()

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

    // Puntual nuevo para el mismo equipo en una TERCERA cancha, a la misma
    // hora que el par fusionado — ninguna de las dos mitades tiene sesión
    // generada todavía.
    const { data: sesionId, error } = await ejecutarComo(principalId, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        'select crear_entrenamiento_puntual($1, $2, $3, $4) as id',
        [equipoId, terceraCanchaId, '2026-06-15T08:30:00.000Z', 5]
      )
      return rows[0].id
    })

    expect(error).toBeNull()

    // Issue #325 (Fase 3, contract): conflicto_aviso vive ahora en eventos.
    const { data: nueva } = await admin
      .from('sesiones')
      .select('eventos(conflicto_aviso)')
      .eq('id', sesionId as string)
      .single()

    expect(relacionUna<{ conflicto_aviso: string | null }>(nueva?.eventos)?.conflicto_aviso).not.toBeNull()

    const { data: incidencias } = await admin
      .from('incidencias')
      .select('tipo, estado')
      .eq('sesion_id', sesionId as string)
    expect(
      incidencias?.some((i) => i.tipo === 'conflicto_horario' && i.estado === 'abierta')
    ).toBe(true)
  })
})

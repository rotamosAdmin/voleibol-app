import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { construirFechaHora, fechaHoyEnZonaClub, sumarDias, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// --- Ayudas locales a este fichero -----------------------------------
// (Se repiten, con pequeñas variaciones, en los otros tests de tests/rpc/
// a propósito: cada fichero es autocontenido, como pide la historia.)

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

/** Pabellón + cancha nuevos, con IDs aleatorios, para no chocar con
 *  sesiones/horarios de otros tests de esta misma ejecución. */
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

/** Equipo de prueba con nombre único (la tabla tiene UNIQUE(nombre)). */
async function crearEquipoDePrueba(
  opciones: { entrenadorPrincipalId?: string | null; entrenadorSecundarioId?: string | null } = {}
): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('equipos').insert({
    id,
    nombre: `Equipo de prueba ${id}`,
    entrenador_principal_id: opciones.entrenadorPrincipalId ?? null,
    entrenador_secundario_id: opciones.entrenadorSecundarioId ?? null,
  })
  if (error) throw error
  return limpieza.equipo(id)
}

/** Horario planificado (recurrente) de prueba, lunes 10:00, vigente desde 2020. */
async function crearHorarioDePrueba(datos: {
  equipoId: string
  canchaId: string
  entrenadorHabitualId?: string | null
}): Promise<string> {
  const { data, error } = await admin
    .from('horarios_planificados')
    .insert({
      equipo_id: datos.equipoId,
      cancha_id: datos.canchaId,
      entrenador_habitual_id: datos.entrenadorHabitualId ?? null,
      dia_semana: 1,
      hora_inicio: '10:00:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el horario de prueba: ${error?.message}`)
  return data.id as string
}

/** Bugfix #146: un entrenamiento terminado ya no se puede cancelar ni
 *  deshacer su cancelación, así que las fechas de prueba tienen que ser
 *  futuras (relativas a hoy), no fijas. Devuelve el día de la semana
 *  `diaSemana` (0-6) de dentro de entre 1 y 2 semanas. */
function fechaFutura(diaSemana: number): string {
  const desde = sumarDias(fechaHoyEnZonaClub(zona).fechaISO, 7)
  const dia = new Date(`${desde}T12:00:00Z`).getUTCDay()
  return sumarDias(desde, (diaSemana - dia + 7) % 7)
}

// Lunes — coincide con dia_semana=1 del horario de prueba, aunque
// cancelar_ocurrencia_horario() no exige esa coincidencia.
const FECHA_OCURRENCIA = fechaFutura(1)

// --- Tests -------------------------------------------------------------

describe('cancelar_ocurrencia_horario', () => {
  it('el entrenador principal cancela una ocurrencia futura sin sesión generada', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId })

    const { error } = await ejecutarComo(principalId, (client) =>
      client.query('select cancelar_ocurrencia_horario($1, $2, $3)', [horarioId, FECHA_OCURRENCIA, 'faltan_jugadores'])
    )
    expect(error).toBeNull()

    const { data: override } = await admin
      .from('horarios_ocurrencias_canceladas')
      .select('motivo, cancelado_por')
      .eq('horario_planificado_id', horarioId)
      .eq('fecha', FECHA_OCURRENCIA)
      .single()

    expect(override?.motivo).toBe('faltan_jugadores')
    expect(override?.cancelado_por).toBe(principalId)

    const { data: historial } = await admin
      .from('historial_cancelaciones')
      .select('accion')
      .eq('horario_planificado_id', horarioId)
      .eq('fecha_ocurrencia', FECHA_OCURRENCIA)
      .single()
    expect(historial?.accion).toBe('cancelada')
  })

  it('el entrenador habitual ("temporal") puede cancelar aunque no sea principal/secundario del equipo', async () => {
    const temporalId = await idDe('entrenadorSecundario')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId, entrenadorHabitualId: temporalId })

    const { error } = await ejecutarComo(temporalId, (client) =>
      client.query('select cancelar_ocurrencia_horario($1, $2, $3)', [horarioId, FECHA_OCURRENCIA, 'faltan_jugadores'])
    )
    expect(error).toBeNull()
  })

  // Regresión del bug #105: si el horario no tiene entrenador_habitual_id
  // asignado (NULL) y el llamante tampoco es principal/secundario del
  // equipo, la comparación "entrenador_habitual_id = auth.uid()" daba NULL
  // y el guard se saltaba.
  it('un entrenador sin relación con el equipo NI con el horario NO puede cancelar', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const ajenoId = await idDe('entrenadorAjeno')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId })

    const { error } = await ejecutarComo(ajenoId, (client) =>
      client.query('select cancelar_ocurrencia_horario($1, $2, $3)', [horarioId, FECHA_OCURRENCIA, 'faltan_jugadores'])
    )

    expect(error).not.toBeNull()

    const { data: override } = await admin
      .from('horarios_ocurrencias_canceladas')
      .select('horario_planificado_id')
      .eq('horario_planificado_id', horarioId)
      .eq('fecha', FECHA_OCURRENCIA)
      .maybeSingle()
    expect(override).toBeNull()
  })

  it('rechaza cancelar si ya existe una sesión generada para esa fecha', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId })

    // Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
    // duracion_minutos/horario_planificado_id viven ahora en eventos.
    const { data: eventoDePrueba } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        horario_planificado_id: horarioId,
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(zona, FECHA_OCURRENCIA, '10:00'),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({
      evento_id: eventoDePrueba!.id,
      estado: 'pendiente',
    })

    const { error } = await ejecutarComo(principalId, (client) =>
      client.query('select cancelar_ocurrencia_horario($1, $2, $3)', [horarioId, FECHA_OCURRENCIA, 'faltan_jugadores'])
    )

    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/ya existe una sesión generada/i)
  })

  // Regresión del bugfix #146: una ocurrencia ya pasada (sin materializar,
  // así que sin estado) no se puede cancelar.
  it('bugfix #146: no se puede cancelar una ocurrencia que ya ha terminado', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId })
    const fechaPasada = sumarDias(fechaHoyEnZonaClub(zona).fechaISO, -7)

    const { error } = await ejecutarComo(principalId, (client) =>
      client.query('select cancelar_ocurrencia_horario($1, $2, $3)', [horarioId, fechaPasada, 'faltan_jugadores'])
    )

    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/ya ha terminado/i)

    const { data: override } = await admin
      .from('horarios_ocurrencias_canceladas')
      .select('horario_planificado_id')
      .eq('horario_planificado_id', horarioId)
      .eq('fecha', fechaPasada)
      .maybeSingle()
    expect(override).toBeNull()
  })
})

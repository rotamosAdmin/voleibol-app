import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { relacionUna } from '../setup/relacionUna'

// Regresión de la techdebt #150: comprobar_conflicto_al_generar_sesion()
// (trigger AFTER INSERT ON sesiones, solo si horario_planificado_id IS NOT
// NULL) usa app_current_user_id() como reportado_por de la incidencia de
// conflicto_horario que crea. Se ejercita insertando directamente vía
// lib/db/conTransaccion() con app.current_user_id fijado al propio
// entrenador — igual que hace lib/generarSesiones.ts:asegurarSesionesDeHoy()
// en producción (antes se insertaba con un cliente JWT, que deja de tener
// identidad sin el fallback a auth.uid(), techdebt #157).

const CANCHA_SEED_ID = '00000000-0000-0000-0000-000000000002'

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

async function crearEquipoDePrueba(entrenadorPrincipalId: string): Promise<string> {
  const id = randomUUID()
  const { error } = await admin
    .from('equipos')
    .insert({ id, nombre: `Equipo de prueba ${id}`, entrenador_principal_id: entrenadorPrincipalId })
  if (error) throw error
  return limpieza.equipo(id)
}

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  limpieza.pabellon(pabellonId)
  return canchaId
}

// Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
// duracion_minutos/horario_planificado_id/motivo_cancelacion viven ahora en
// eventos, no en sesiones — hace falta crear primero el evento.
async function crearEventoDePrueba(datos: {
  equipoId: string
  canchaId: string
  fechaHora: string
  horarioPlanificadoId?: string | null
  estado?: string
  motivoCancelacion?: string | null
}): Promise<string> {
  const { data, error } = await admin
    .from('eventos')
    .insert({
      tipo: 'entrenamiento',
      equipo_id: datos.equipoId,
      cancha_id: datos.canchaId,
      fecha_hora: datos.fechaHora,
      duracion_minutos: 90,
      horario_planificado_id: datos.horarioPlanificadoId ?? null,
      estado: datos.estado === 'cancelada' ? 'cancelado' : 'pendiente',
      motivo_cancelacion: datos.motivoCancelacion ?? null,
    })
    .select('id')
    .single()
  if (error || !data) throw error ?? new Error('No se pudo crear el evento de prueba')
  return data.id as string
}

/** Lee conflicto_aviso (issue #325: ahora vive en eventos) de una sesión por su id. */
async function conflictoAvisoDeSesion(sesionId: string): Promise<string | null> {
  const { data } = await admin.from('sesiones').select('eventos(conflicto_aviso)').eq('id', sesionId).single()
  return relacionUna<{ conflicto_aviso: string | null }>(data?.eventos)?.conflicto_aviso ?? null
}

async function crearHorarioRecurrenteDePrueba(datos: { equipoId: string; entrenadorHabitualId: string }): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('horarios_planificados').insert({
    id,
    equipo_id: datos.equipoId,
    cancha_id: CANCHA_SEED_ID,
    entrenador_habitual_id: datos.entrenadorHabitualId,
    dia_semana: 1,
    hora_inicio: '10:00',
    duracion_minutos: 90,
  })
  if (error) throw error
  return id
}

describe('comprobar_conflicto_al_generar_sesion', () => {
  it('al insertar una sesión recurrente que se solapa con otra existente, crea la incidencia con reportado_por = quien la inserta', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba(principalId)
    const horarioId = await crearHorarioRecurrenteDePrueba({ equipoId, entrenadorHabitualId: principalId })
    const fechaHora = new Date().toISOString()

    // Sesión ya existente (puntual, sin horario) que ocupa el mismo hueco.
    const sesionExistenteId = randomUUID()
    const eventoExistenteId = await crearEventoDePrueba({ equipoId, canchaId: CANCHA_SEED_ID, fechaHora })
    const { error: errorExistente } = await admin.from('sesiones').insert({
      id: sesionExistenteId,
      evento_id: eventoExistenteId,
      estado: 'pendiente',
    })
    expect(errorExistente).toBeNull()

    // Sesión recurrente nueva: primero su evento (igual que hace
    // generarSesiones.ts), y solo luego la sesión — con app.current_user_id
    // fijado al propio entrenador (para que app_current_user_id() tenga un
    // valor real dentro del trigger).
    const eventoNuevoId = await crearEventoDePrueba({
      equipoId, canchaId: CANCHA_SEED_ID, fechaHora, horarioPlanificadoId: horarioId,
    })
    const sesionNuevaId = randomUUID()
    const { error: errorNueva } = await ejecutarComo(principalId, (client) =>
      client.query(
        `insert into sesiones (id, evento_id, entrenador_asignado_id, entrenador_real_id, estado)
         values ($1, $2, $3, $3, 'pendiente')`,
        [sesionNuevaId, eventoNuevoId, principalId]
      )
    )
    expect(errorNueva).toBeNull()

    expect(await conflictoAvisoDeSesion(sesionNuevaId)).not.toBeNull()
    expect(await conflictoAvisoDeSesion(sesionExistenteId)).not.toBeNull()

    const { data: incidencia } = await admin
      .from('incidencias')
      .select('tipo, estado, reportado_por')
      .eq('sesion_id', sesionNuevaId)
      .eq('tipo', 'conflicto_horario')
      .single()

    expect(incidencia?.estado).toBe('abierta')
    expect(incidencia?.reportado_por).toBe(principalId)
  })

  it('issue #164: si el propio equipo ya entrena a la vez en OTRA cancha, avisa aunque no haya colisión de cancha', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba(principalId)
    const horarioId = await crearHorarioRecurrenteDePrueba({ equipoId, entrenadorHabitualId: principalId })
    const otraCanchaId = await crearCanchaDePrueba()
    const fechaHora = new Date().toISOString()

    // Sesión puntual ya existente del MISMO equipo, en una cancha distinta
    // a la del horario recurrente que va a generarse ahora.
    const sesionExistenteId = randomUUID()
    const eventoExistenteId = await crearEventoDePrueba({ equipoId, canchaId: otraCanchaId, fechaHora })
    await admin.from('sesiones').insert({ id: sesionExistenteId, evento_id: eventoExistenteId, estado: 'pendiente' })

    const eventoNuevoId = await crearEventoDePrueba({
      equipoId, canchaId: CANCHA_SEED_ID, fechaHora, horarioPlanificadoId: horarioId,
    })
    const sesionNuevaId = randomUUID()
    const { error: errorNueva } = await ejecutarComo(principalId, (client) =>
      client.query(
        `insert into sesiones (id, evento_id, entrenador_asignado_id, entrenador_real_id, estado)
         values ($1, $2, $3, $3, 'pendiente')`,
        [sesionNuevaId, eventoNuevoId, principalId]
      )
    )
    expect(errorNueva).toBeNull()

    expect(await conflictoAvisoDeSesion(sesionNuevaId)).not.toBeNull()
    expect(await conflictoAvisoDeSesion(sesionExistenteId)).toContain('otra cancha')

    const { data: incidencia } = await admin
      .from('incidencias')
      .select('estado')
      .eq('sesion_id', sesionNuevaId)
      .eq('tipo', 'conflicto_horario')
      .maybeSingle()
    expect(incidencia?.estado).toBe('abierta')
  })

  it('issue #261: si el par de horarios está fusionado (issue #259), NO avisa aunque el equipo entrene a la vez en otra cancha', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba(principalId)
    // Dos canchas de prueba propias — CANCHA_SEED_ID se comparte con el
    // resto de tests de este fichero (y con ejecuciones anteriores, sin
    // limpieza entre ellas) y puede tener sesiones "pendiente" que se
    // solapan en el tiempo por pura coincidencia de reloj, disparando un
    // conflicto de "misma cancha" ajeno por completo a la fusión que
    // este test quiere comprobar.
    const canchaId = await crearCanchaDePrueba()
    const otraCanchaId = await crearCanchaDePrueba()
    const fechaHora = new Date().toISOString()

    const horarioId = randomUUID()
    const { error: errorHorario } = await admin.from('horarios_planificados').insert({
      id: horarioId,
      equipo_id: equipoId,
      cancha_id: canchaId,
      entrenador_habitual_id: principalId,
      dia_semana: 1,
      hora_inicio: '10:00',
      duracion_minutos: 90,
    })
    expect(errorHorario).toBeNull()

    const otroHorarioId = randomUUID()
    const { error: errorOtroHorario } = await admin.from('horarios_planificados').insert({
      id: otroHorarioId,
      equipo_id: equipoId,
      cancha_id: otraCanchaId,
      entrenador_habitual_id: principalId,
      dia_semana: 1,
      hora_inicio: '10:00',
      duracion_minutos: 90,
    })
    expect(errorOtroHorario).toBeNull()

    // Fusión en ambos sentidos, igual que lib/db/fusionHorarios.ts.
    await admin.from('horarios_planificados').update({ fusionado_con_id: otroHorarioId }).eq('id', horarioId)
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioId }).eq('id', otroHorarioId)

    // Sesión de la OTRA mitad del par fusionado, ya generada.
    const sesionExistenteId = randomUUID()
    const eventoExistenteId = await crearEventoDePrueba({
      equipoId, canchaId: otraCanchaId, fechaHora, horarioPlanificadoId: otroHorarioId,
    })
    await admin.from('sesiones').insert({ id: sesionExistenteId, evento_id: eventoExistenteId, estado: 'pendiente' })

    const eventoNuevoId = await crearEventoDePrueba({
      equipoId, canchaId, fechaHora, horarioPlanificadoId: horarioId,
    })
    const sesionNuevaId = randomUUID()
    const { error: errorNueva } = await ejecutarComo(principalId, (client) =>
      client.query(
        `insert into sesiones (id, evento_id, entrenador_asignado_id, entrenador_real_id, estado)
         values ($1, $2, $3, $3, 'pendiente')`,
        [sesionNuevaId, eventoNuevoId, principalId]
      )
    )
    expect(errorNueva).toBeNull()

    expect(await conflictoAvisoDeSesion(sesionNuevaId)).toBeNull()
    expect(await conflictoAvisoDeSesion(sesionExistenteId)).toBeNull()

    const { data: incidencia } = await admin
      .from('incidencias')
      .select('id')
      .eq('sesion_id', sesionNuevaId)
      .eq('tipo', 'conflicto_horario')
      .maybeSingle()
    expect(incidencia).toBeNull()
  })

  it('una sesión que nace ya cancelada no genera ningún conflicto ni incidencia', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba(principalId)
    const horarioId = await crearHorarioRecurrenteDePrueba({ equipoId, entrenadorHabitualId: principalId })
    const fechaHora = new Date().toISOString()

    const sesionExistenteId = randomUUID()
    const eventoExistenteId = await crearEventoDePrueba({ equipoId, canchaId: CANCHA_SEED_ID, fechaHora })
    await admin.from('sesiones').insert({ id: sesionExistenteId, evento_id: eventoExistenteId, estado: 'pendiente' })

    const eventoCanceladoId = await crearEventoDePrueba({
      equipoId, canchaId: CANCHA_SEED_ID, fechaHora, horarioPlanificadoId: horarioId,
      estado: 'cancelada', motivoCancelacion: 'otros',
    })
    const sesionCanceladaId = randomUUID()
    const { error } = await ejecutarComo(principalId, (client) =>
      client.query(
        `insert into sesiones (id, evento_id, entrenador_asignado_id, entrenador_real_id, estado)
         values ($1, $2, $3, $3, 'cancelada')`,
        [sesionCanceladaId, eventoCanceladoId, principalId]
      )
    )
    expect(error).toBeNull()

    const { data: incidencia } = await admin
      .from('incidencias')
      .select('id')
      .eq('sesion_id', sesionCanceladaId)
      .eq('tipo', 'conflicto_horario')
      .maybeSingle()

    expect(incidencia).toBeNull()
  })
})

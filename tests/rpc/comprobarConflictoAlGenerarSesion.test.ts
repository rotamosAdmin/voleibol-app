import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { clienteComo } from '../setup/clienteComo'

// Regresión de la techdebt #150: comprobar_conflicto_al_generar_sesion()
// (trigger AFTER INSERT ON sesiones, solo si horario_recurrente_id IS NOT
// NULL) usa auth.uid() como reportado_por de la incidencia de
// conflicto_horario que crea. No tenía ningún test propio — solo se
// ejercita al materializar una sesión recurrente
// (lib/generarSesiones.ts:asegurarSesionesDeHoy, sin test de integración
// propio), así que se dispara aquí insertando directamente, con el cliente
// autenticado del propio entrenador (para tener un auth.uid() real, no NULL
// como con el cliente admin/service_role).

const CANCHA_SEED_ID = '00000000-0000-0000-0000-000000000002'

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('perfiles').select('id').eq('email', email).single()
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
  return id
}

async function crearHorarioRecurrenteDePrueba(datos: { equipoId: string; entrenadorHabitualId: string }): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('horarios_recurrentes').insert({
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
    const { error: errorExistente } = await admin.from('sesiones').insert({
      id: sesionExistenteId,
      equipo_id: equipoId,
      cancha_id: CANCHA_SEED_ID,
      fecha_hora: fechaHora,
      estado: 'pendiente',
      duracion_minutos: 90,
    })
    expect(errorExistente).toBeNull()

    // Sesión recurrente nueva, insertada por el propio entrenador (para que
    // auth.uid() tenga un valor real dentro del trigger).
    const sesionNuevaId = randomUUID()
    const cliente = await clienteComo('entrenadorPrincipal')
    const { error: errorNueva } = await cliente.from('sesiones').insert({
      id: sesionNuevaId,
      horario_recurrente_id: horarioId,
      equipo_id: equipoId,
      cancha_id: CANCHA_SEED_ID,
      entrenador_asignado_id: principalId,
      entrenador_real_id: principalId,
      fecha_hora: fechaHora,
      estado: 'pendiente',
      duracion_minutos: 90,
    })
    expect(errorNueva).toBeNull()

    const { data: sesionNueva } = await admin
      .from('sesiones')
      .select('conflicto_aviso')
      .eq('id', sesionNuevaId)
      .single()
    expect(sesionNueva?.conflicto_aviso).not.toBeNull()

    const { data: sesionExistente } = await admin
      .from('sesiones')
      .select('conflicto_aviso')
      .eq('id', sesionExistenteId)
      .single()
    expect(sesionExistente?.conflicto_aviso).not.toBeNull()

    const { data: incidencia } = await admin
      .from('incidencias')
      .select('tipo, estado, reportado_por')
      .eq('sesion_id', sesionNuevaId)
      .eq('tipo', 'conflicto_horario')
      .single()

    expect(incidencia?.estado).toBe('abierta')
    expect(incidencia?.reportado_por).toBe(principalId)
  })

  it('una sesión que nace ya cancelada no genera ningún conflicto ni incidencia', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba(principalId)
    const horarioId = await crearHorarioRecurrenteDePrueba({ equipoId, entrenadorHabitualId: principalId })
    const fechaHora = new Date().toISOString()

    const sesionExistenteId = randomUUID()
    await admin.from('sesiones').insert({
      id: sesionExistenteId,
      equipo_id: equipoId,
      cancha_id: CANCHA_SEED_ID,
      fecha_hora: fechaHora,
      estado: 'pendiente',
      duracion_minutos: 90,
    })

    const sesionCanceladaId = randomUUID()
    const cliente = await clienteComo('entrenadorPrincipal')
    const { error } = await cliente.from('sesiones').insert({
      id: sesionCanceladaId,
      horario_recurrente_id: horarioId,
      equipo_id: equipoId,
      cancha_id: CANCHA_SEED_ID,
      entrenador_asignado_id: principalId,
      entrenador_real_id: principalId,
      fecha_hora: fechaHora,
      estado: 'cancelada',
      motivo_cancelacion: 'otros',
      duracion_minutos: 90,
    })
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

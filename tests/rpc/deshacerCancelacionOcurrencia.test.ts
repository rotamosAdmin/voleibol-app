import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { clienteComo } from '../setup/clienteComo'

// --- Ayudas locales a este fichero -----------------------------------
// (Se repiten, con pequeñas variaciones, en los otros tests de tests/rpc/
// a propósito: cada fichero es autocontenido, como pide la historia.)

/** Pabellón + cancha nuevos, con IDs aleatorios. Esta función comprueba
 *  solapamientos reales (comprobar_conflicto_horario), así que cada test
 *  necesita su propia cancha "limpia". */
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

  return canchaId
}

/** Id de perfil (= id de auth.users) de un usuario de prueba, buscado por
 *  su email con el cliente admin (salta RLS). */
async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('perfiles').select('id').eq('email', email).single()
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
  return id
}

/** Horario planificado (recurrente) de prueba, lunes 10:00, vigente desde 2020. */
async function crearHorarioDePrueba(datos: {
  equipoId: string
  canchaId: string
  entrenadorHabitualId?: string | null
}): Promise<string> {
  const { data, error } = await admin
    .from('horarios_recurrentes')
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

async function cancelarOcurrenciaDePrueba(horarioId: string, fecha: string): Promise<void> {
  const { error } = await admin
    .from('horarios_ocurrencias_canceladas')
    .insert({ horario_recurrente_id: horarioId, fecha, motivo: 'faltan_jugadores' })
  if (error) throw error
}

// 2026-06-15 es lunes — coincide con dia_semana=1 del horario de prueba,
// aunque deshacer_cancelacion_ocurrencia() no exige esa coincidencia.
const FECHA_OCURRENCIA = '2026-06-15'

// --- Tests -------------------------------------------------------------

describe('deshacer_cancelacion_ocurrencia', () => {
  it('el entrenador principal deshace la cancelación, eliminando el override', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId })
    await cancelarOcurrenciaDePrueba(horarioId, FECHA_OCURRENCIA)

    const cliente = await clienteComo('entrenadorPrincipal')
    const { error } = await cliente.rpc('deshacer_cancelacion_ocurrencia', {
      p_horario_id: horarioId,
      p_fecha: FECHA_OCURRENCIA,
      p_motivo: 'ya_no_aplica_motivo',
    })
    expect(error).toBeNull()

    const { data: override } = await admin
      .from('horarios_ocurrencias_canceladas')
      .select('horario_recurrente_id')
      .eq('horario_recurrente_id', horarioId)
      .eq('fecha', FECHA_OCURRENCIA)
      .maybeSingle()
    expect(override).toBeNull()

    const { data: historial } = await admin
      .from('historial_cancelaciones')
      .select('accion')
      .eq('horario_recurrente_id', horarioId)
      .eq('fecha_ocurrencia', FECHA_OCURRENCIA)
      .eq('accion', 'deshecha')
      .maybeSingle()
    expect(historial?.accion).toBe('deshecha')
  })

  // Regresión del bug #105: si el horario no tiene entrenador_habitual_id
  // asignado (NULL) y el llamante tampoco es principal/secundario del
  // equipo, la comparación "entrenador_habitual_id = auth.uid()" daba NULL
  // y el guard se saltaba.
  it('un entrenador sin relación con el equipo NI con el horario NO puede deshacer', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId })
    await cancelarOcurrenciaDePrueba(horarioId, FECHA_OCURRENCIA)

    const cliente = await clienteComo('entrenadorAjeno')
    const { error } = await cliente.rpc('deshacer_cancelacion_ocurrencia', {
      p_horario_id: horarioId,
      p_fecha: FECHA_OCURRENCIA,
      p_motivo: 'ya_no_aplica_motivo',
    })

    expect(error).not.toBeNull()

    const { data: override } = await admin
      .from('horarios_ocurrencias_canceladas')
      .select('horario_recurrente_id')
      .eq('horario_recurrente_id', horarioId)
      .eq('fecha', FECHA_OCURRENCIA)
      .maybeSingle()
    expect(override).not.toBeNull()
  })

  it('rechaza deshacer si esa fecha no estaba cancelada', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId })

    // Miércoles (2026-06-17), no adyacente al lunes del horario (dia_semana
    // = 1): así comprobar_conflicto_horario() no encuentra ahí ninguna
    // ocurrencia vigente de ESTE MISMO horario y no lo confunde consigo
    // mismo al no existir todavía ningún override para esta fecha (a
    // diferencia del resto de tests de este fichero, aquí no hay
    // cancelación previa que excluya al propio horario del chequeo).
    const fechaSinCancelar = '2026-06-17'

    const cliente = await clienteComo('admin')
    const { error } = await cliente.rpc('deshacer_cancelacion_ocurrencia', {
      p_horario_id: horarioId,
      p_fecha: fechaSinCancelar,
      p_motivo: 'ya_no_aplica_motivo',
    })

    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/no estaba cancelada/i)
  })

  it('rechaza deshacer si otro entrenamiento ya ocupa el hueco liberado', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const otroEquipoId = await crearEquipoDePrueba()
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId })
    await cancelarOcurrenciaDePrueba(horarioId, FECHA_OCURRENCIA)

    // Horario 10:00–11:30 hora de Madrid = 08:00–09:30 UTC en junio (verano).
    // Otro entrenamiento activo ocupa ahora ese mismo hueco.
    await admin.from('sesiones').insert({
      equipo_id: otroEquipoId,
      cancha_id: canchaId,
      fecha_hora: `${FECHA_OCURRENCIA}T08:30:00.000Z`,
      duracion_minutos: 90,
      estado: 'pendiente',
    })

    const cliente = await clienteComo('admin')
    const { error } = await cliente.rpc('deshacer_cancelacion_ocurrencia', {
      p_horario_id: horarioId,
      p_fecha: FECHA_OCURRENCIA,
      p_motivo: 'ya_no_aplica_motivo',
    })

    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/ya no se puede deshacer/i)
  })
})

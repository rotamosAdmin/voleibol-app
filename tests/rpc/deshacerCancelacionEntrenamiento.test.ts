import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { relacionUna } from '../setup/relacionUna'

// --- Ayudas locales a este fichero -----------------------------------
// (Se repiten, con pequeñas variaciones, en los otros tests de tests/rpc/
// a propósito: cada fichero es autocontenido, como pide la historia.)

// Cancha fija creada por supabase/seed.sql. Válida para los tests que no
// dependen de solapamientos de horario (todos salvo el último de este
// fichero, que necesita una cancha propia).
const CANCHA_SEED_ID = '00000000-0000-0000-0000-000000000002'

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

/** Sesión de prueba insertada directamente con el cliente admin (salta RLS). */
// Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
// duracion_minutos/motivo_cancelacion viven ahora en eventos.
async function crearSesionDePrueba(datos: {
  equipoId: string
  canchaId?: string
  entrenadorAsignadoId?: string | null
  entrenadorRealId?: string | null
  fechaHora?: string
  estado?: 'pendiente' | 'en_curso' | 'finalizada' | 'cancelada'
  duracionMinutos?: number
  motivoCancelacion?: string | null
}): Promise<string> {
  const id = randomUUID()
  const { data: evento, error: errorEvento } = await admin
    .from('eventos')
    .insert({
      tipo: 'entrenamiento',
      equipo_id: datos.equipoId,
      cancha_id: datos.canchaId ?? CANCHA_SEED_ID,
      fecha_hora: datos.fechaHora ?? new Date().toISOString(),
      duracion_minutos: datos.duracionMinutos ?? 90,
      estado: datos.estado === 'cancelada' ? 'cancelado' : 'pendiente',
      motivo_cancelacion: datos.motivoCancelacion ?? null,
    })
    .select('id')
    .single()
  if (errorEvento || !evento) throw errorEvento ?? new Error('No se pudo crear el evento de prueba')

  const { error } = await admin.from('sesiones').insert({
    id,
    evento_id: evento.id,
    entrenador_asignado_id: datos.entrenadorAsignadoId ?? null,
    entrenador_real_id: datos.entrenadorRealId ?? null,
    estado: datos.estado ?? 'pendiente',
  })
  if (error) throw error
  return id
}

/** Pabellón + cancha nuevos, para el test que necesita provocar un
 *  solapamiento real (sesion_sigue_en_conflicto). */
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

// Bugfix #146: un entrenamiento terminado ya no se puede deshacer, así que
// los que sí deben poder deshacerse empiezan dentro de una semana, no en
// una fecha fija que acaba quedándose en el pasado.
const INICIO_FUTURO = Date.now() + 7 * 24 * 60 * 60_000

// --- Tests -------------------------------------------------------------

describe('deshacer_cancelacion_entrenamiento', () => {
  it('el entrenador principal deshace la cancelación, volviendo la sesión a pendiente', async () => {
    // Cancha propia y fecha explícita: deshacer_cancelacion_entrenamiento()
    // comprueba sesion_sigue_en_conflicto() contra TODA la cancha, así que
    // no puede compartir la cancha fija de seed.sql con "ahora mismo" (otros
    // ficheros de este mismo run insertan ahí sesiones a la hora actual).
    const principalId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const sesionId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      estado: 'cancelada',
      motivoCancelacion: 'faltan_jugadores',
      fechaHora: new Date(INICIO_FUTURO).toISOString(),
    })

    const { error } = await ejecutarComo(principalId, (client) =>
      client.query('select deshacer_cancelacion_entrenamiento($1, $2)', [sesionId, 'ya_no_aplica_motivo'])
    )
    expect(error).toBeNull()

    // Issue #325 (Fase 3, contract): motivo_cancelacion vive ahora en eventos.
    const { data: sesion } = await admin
      .from('sesiones')
      .select('estado, eventos(motivo_cancelacion)')
      .eq('id', sesionId)
      .single()
    expect(sesion?.estado).toBe('pendiente')
    expect(relacionUna<{ motivo_cancelacion: string | null }>(sesion?.eventos)?.motivo_cancelacion).toBeNull()

    const { data: historial } = await admin
      .from('historial_cancelaciones')
      .select('accion')
      .eq('sesion_id', sesionId)
      .eq('accion', 'deshecha')
      .maybeSingle()
    expect(historial?.accion).toBe('deshecha')
  })

  // Regresión del bug #105: si la sesión no tiene entrenador
  // asignado/real (ambos NULL) y el llamante tampoco es principal/secundario
  // del equipo, la comparación "columna = auth.uid()" daba NULL y el guard
  // se saltaba, dejando deshacer a cualquier entrenador autenticado.
  it('un entrenador sin relación con el equipo NO puede deshacer la cancelación', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const ajenoId = await idDe('entrenadorAjeno')
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const sesionId = await crearSesionDePrueba({
      equipoId,
      estado: 'cancelada',
      motivoCancelacion: 'faltan_jugadores',
    })

    const { error } = await ejecutarComo(ajenoId, (client) =>
      client.query('select deshacer_cancelacion_entrenamiento($1, $2)', [sesionId, 'ya_no_aplica_motivo'])
    )

    expect(error).not.toBeNull()

    const { data: sesion } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(sesion?.estado).toBe('cancelada')
  })

  it('rechaza deshacer si la sesión no está cancelada', async () => {
    const adminId = await idDe('admin')
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({ equipoId, estado: 'pendiente' })

    const { error } = await ejecutarComo(adminId, (client) =>
      client.query('select deshacer_cancelacion_entrenamiento($1, $2)', [sesionId, 'ya_no_aplica_motivo'])
    )

    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/no está cancelada/i)
  })

  it('rechaza deshacer si otro entrenamiento ya ocupa el hueco liberado', async () => {
    const adminId = await idDe('admin')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const otroEquipoId = await crearEquipoDePrueba()

    const sesionCanceladaId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      estado: 'cancelada',
      motivoCancelacion: 'faltan_jugadores',
      fechaHora: new Date(INICIO_FUTURO).toISOString(),
    })

    // Otro entrenamiento activo ocupa ahora el mismo hueco (misma cancha,
    // horario solapado).
    await crearSesionDePrueba({
      equipoId: otroEquipoId,
      canchaId,
      estado: 'pendiente',
      fechaHora: new Date(INICIO_FUTURO + 30 * 60_000).toISOString(),
    })

    const { error } = await ejecutarComo(adminId, (client) =>
      client.query('select deshacer_cancelacion_entrenamiento($1, $2)', [sesionCanceladaId, 'ya_no_aplica_motivo'])
    )

    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/ya no se puede deshacer/i)
  })

  // Regresión del bugfix #146: un entrenamiento terminado cancelado se
  // queda cancelado.
  it('bugfix #146: no se puede deshacer la cancelación de un entrenamiento que ya ha terminado', async () => {
    const adminId = await idDe('admin')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      estado: 'cancelada',
      motivoCancelacion: 'faltan_jugadores',
      fechaHora: new Date(Date.now() - 3 * 60 * 60_000).toISOString(),
    })

    const { error } = await ejecutarComo(adminId, (client) =>
      client.query('select deshacer_cancelacion_entrenamiento($1, $2)', [sesionId, 'ya_no_aplica_motivo'])
    )

    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/ya ha terminado/i)

    const { data: sesion } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(sesion?.estado).toBe('cancelada')
  })
})

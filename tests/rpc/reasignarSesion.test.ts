import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// --- Ayudas locales a este fichero -----------------------------------
// (Se repiten, con pequeñas variaciones, en los otros tests de tests/rpc/
// a propósito: cada fichero es autocontenido, como pide la historia.)

// Cancha fija creada por supabase/seed.sql. Válida aquí porque este
// fichero no depende de solapamientos de horario.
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

/** Equipo de prueba con nombre único (la tabla tiene UNIQUE(nombre)), para
 *  que no choque con equipos creados por otros tests de esta misma ejecución. */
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

/** Sesión de prueba insertada directamente con el cliente admin (salta RLS).
 *  Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
 *  duracion_minutos viven ahora en eventos, no en sesiones. */
async function crearSesionDePrueba(datos: {
  equipoId: string
  canchaId?: string
  entrenadorAsignadoId?: string | null
  entrenadorRealId?: string | null
  fechaHora?: string
  estado?: 'pendiente' | 'en_curso' | 'finalizada' | 'cancelada'
  duracionMinutos?: number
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

// --- Tests -------------------------------------------------------------

describe('reasignar_sesion', () => {
  it('un admin puede reasignar cualquier sesión', async () => {
    const equipoId = await crearEquipoDePrueba()
    const ajenoId = await idDe('entrenadorAjeno')
    const principalId = await idDe('entrenadorPrincipal')
    const sesionId = await crearSesionDePrueba({
      equipoId,
      estado: 'pendiente',
      entrenadorAsignadoId: ajenoId,
      entrenadorRealId: ajenoId,
    })

    const adminId = await idDe('admin')
    const { error } = await ejecutarComo(adminId, (client) =>
      client.query('select reasignar_sesion($1, $2)', [sesionId, principalId])
    )
    expect(error).toBeNull()

    const { data: sesion } = await admin
      .from('sesiones')
      .select('entrenador_real_id')
      .eq('id', sesionId)
      .single()
    expect(sesion?.entrenador_real_id).toBe(principalId)
  })

  it('el entrenador asignado/real de la sesión puede reasignarla', async () => {
    const equipoId = await crearEquipoDePrueba()
    const principalId = await idDe('entrenadorPrincipal')
    const secundarioId = await idDe('entrenadorSecundario')
    const sesionId = await crearSesionDePrueba({
      equipoId,
      estado: 'pendiente',
      entrenadorAsignadoId: principalId,
      entrenadorRealId: principalId,
    })

    const { error } = await ejecutarComo(principalId, (client) =>
      client.query('select reasignar_sesion($1, $2)', [sesionId, secundarioId])
    )
    expect(error).toBeNull()
  })

  it('el segundo entrenador del equipo puede reasignar aunque no lleve la sesión', async () => {
    const secundarioId = await idDe('entrenadorSecundario')
    const ajenoId = await idDe('entrenadorAjeno')
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba({ entrenadorSecundarioId: secundarioId })
    const sesionId = await crearSesionDePrueba({
      equipoId,
      estado: 'pendiente',
      entrenadorAsignadoId: ajenoId,
      entrenadorRealId: ajenoId,
    })

    const { error } = await ejecutarComo(secundarioId, (client) =>
      client.query('select reasignar_sesion($1, $2)', [sesionId, principalId])
    )
    expect(error).toBeNull()
  })

  it('un entrenador sin relación con el equipo NO puede reasignar', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const secundarioId = await idDe('entrenadorSecundario')
    const ajenoId = await idDe('entrenadorAjeno')
    const equipoId = await crearEquipoDePrueba({
      entrenadorPrincipalId: principalId,
      entrenadorSecundarioId: secundarioId,
    })
    const sesionId = await crearSesionDePrueba({
      equipoId,
      estado: 'pendiente',
      entrenadorAsignadoId: principalId,
      entrenadorRealId: principalId,
    })

    const { error } = await ejecutarComo(ajenoId, (client) =>
      client.query('select reasignar_sesion($1, $2)', [sesionId, secundarioId])
    )
    expect(error).not.toBeNull()
  })

  // Regresión del bug #105: el test anterior no lo detectaba porque la
  // sesión ya tenía entrenador_asignado_id/entrenador_real_id rellenos. Si
  // ambos son NULL (sesión aún sin tomar, el caso más común) y el llamante
  // tampoco es principal/secundario del equipo, la comparación "columna =
  // auth.uid()" daba NULL y el guard se saltaba.
  it('un entrenador sin relación con el equipo NO puede reasignar una sesión sin entrenador asignado ni real', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const secundarioId = await idDe('entrenadorSecundario')
    const ajenoId = await idDe('entrenadorAjeno')
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const sesionId = await crearSesionDePrueba({ equipoId, estado: 'pendiente' })

    const { error } = await ejecutarComo(ajenoId, (client) =>
      client.query('select reasignar_sesion($1, $2)', [sesionId, secundarioId])
    )

    expect(error).not.toBeNull()

    const { data: sesion } = await admin
      .from('sesiones')
      .select('entrenador_real_id')
      .eq('id', sesionId)
      .single()
    expect(sesion?.entrenador_real_id).toBeNull()
  })

  it('reasignar una sesión cancelada se rechaza explícitamente', async () => {
    const adminId = await idDe('admin')
    const equipoId = await crearEquipoDePrueba()
    const secundarioId = await idDe('entrenadorSecundario')
    const sesionId = await crearSesionDePrueba({ equipoId, estado: 'cancelada' })

    const { error } = await ejecutarComo(adminId, (client) =>
      client.query('select reasignar_sesion($1, $2)', [sesionId, secundarioId])
    )

    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/no se puede reasignar un entrenamiento cancelado/i)
  })

  it('registra el evento en historial_reasignaciones tras reasignar', async () => {
    const equipoId = await crearEquipoDePrueba()
    const ajenoId = await idDe('entrenadorAjeno')
    const principalId = await idDe('entrenadorPrincipal')
    const sesionId = await crearSesionDePrueba({
      equipoId,
      estado: 'pendiente',
      entrenadorAsignadoId: ajenoId,
      entrenadorRealId: ajenoId,
    })

    const adminId = await idDe('admin')
    const { error } = await ejecutarComo(adminId, (client) =>
      client.query('select reasignar_sesion($1, $2)', [sesionId, principalId])
    )
    expect(error).toBeNull()

    const { data: historial } = await admin
      .from('historial_reasignaciones')
      .select('entrenador_anterior_id, entrenador_nuevo_id')
      .eq('sesion_id', sesionId)
      .single()

    expect(historial?.entrenador_anterior_id).toBe(ajenoId)
    expect(historial?.entrenador_nuevo_id).toBe(principalId)
  })
})

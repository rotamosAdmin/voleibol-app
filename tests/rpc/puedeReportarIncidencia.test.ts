import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// --- Ayudas locales a este fichero -----------------------------------
// (Se repiten, con pequeñas variaciones, en los otros tests de tests/rpc/
// a propósito: cada fichero es autocontenido, como pide la historia.)

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Cancha fija creada por supabase/seed.sql. Válida aquí porque este
// fichero no depende de solapamientos de horario.
const CANCHA_SEED_ID = '00000000-0000-0000-0000-000000000002'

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

/** Sesión de prueba insertada directamente con el cliente admin (salta RLS).
 *  Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
 *  duracion_minutos viven ahora en eventos, no en sesiones. */
async function crearSesionDePrueba(datos: {
  equipoId: string
  entrenadorAsignadoId?: string | null
  entrenadorRealId?: string | null
}): Promise<string> {
  const id = randomUUID()
  const { data: evento, error: errorEvento } = await admin
    .from('eventos')
    .insert({
      tipo: 'entrenamiento',
      equipo_id: datos.equipoId,
      cancha_id: CANCHA_SEED_ID,
      fecha_hora: new Date().toISOString(),
      duracion_minutos: 90,
    })
    .select('id')
    .single()
  if (errorEvento || !evento) throw errorEvento ?? new Error('No se pudo crear el evento de prueba')

  const { error } = await admin.from('sesiones').insert({
    id,
    evento_id: evento.id,
    entrenador_asignado_id: datos.entrenadorAsignadoId ?? null,
    entrenador_real_id: datos.entrenadorRealId ?? null,
    estado: 'pendiente',
  })
  if (error) throw error
  return id
}

/** Partido de prueba. Issue #345: equipo_id/cancha_id/fecha_hora viven ahora
 *  en eventos, no en partidos — mismo patrón que crearSesionDePrueba. */
async function crearPartidoDePrueba(datos: { equipoId: string; entrenadorId?: string | null }): Promise<string> {
  const id = randomUUID()
  const { data: evento, error: errorEvento } = await admin
    .from('eventos')
    .insert({
      tipo: 'partido',
      equipo_id: datos.equipoId,
      cancha_id: CANCHA_SEED_ID,
      fecha_hora: new Date().toISOString(),
    })
    .select('id')
    .single()
  if (errorEvento || !evento) throw errorEvento ?? new Error('No se pudo crear el evento de prueba')

  const { error } = await admin.from('partidos').insert({
    id,
    evento_id: evento.id,
    es_local: true,
    rival: `Rival de prueba ${id}`,
    entrenador_id: datos.entrenadorId ?? null,
  })
  if (error) throw error
  return id
}

// --- Tests -------------------------------------------------------------

async function puedeReportar(
  usuarioId: string,
  sesionId: string | null,
  partidoId: string | null
): ReturnType<typeof ejecutarComo<boolean>> {
  return ejecutarComo(usuarioId, async (client) => {
    const { rows } = await client.query<{ puede: boolean }>(
      'select puede_reportar_incidencia($1, $2) as puede',
      [sesionId, partidoId]
    )
    return rows[0].puede
  })
}

describe('puede_reportar_incidencia', () => {
  it('devuelve true siempre para un admin', async () => {
    const adminId = await idDe('admin')
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({ equipoId })

    const { data, error } = await puedeReportar(adminId, sesionId, null)
    expect(error).toBeNull()
    expect(data).toBe(true)
  })

  it('devuelve true para el entrenador asignado/real de la sesión', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({
      equipoId,
      entrenadorAsignadoId: principalId,
      entrenadorRealId: principalId,
    })

    const { data, error } = await puedeReportar(principalId, sesionId, null)
    expect(error).toBeNull()
    expect(data).toBe(true)
  })

  it('devuelve true para el principal/secundario del equipo aunque no lleve la sesión', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const ajenoId = await idDe('entrenadorAjeno')
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const sesionId = await crearSesionDePrueba({
      equipoId,
      entrenadorAsignadoId: ajenoId,
      entrenadorRealId: ajenoId,
    })

    const { data, error } = await puedeReportar(principalId, sesionId, null)
    expect(error).toBeNull()
    expect(data).toBe(true)
  })

  // Regresión del bug #105: si la sesión no tiene entrenador asignado/real
  // (ambos NULL) y el llamante tampoco es principal/secundario del equipo,
  // la función podía devolver NULL en vez de false.
  it('devuelve false (no NULL) para un entrenador sin relación con una sesión sin entrenador asignado', async () => {
    const ajenoId = await idDe('entrenadorAjeno')
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({ equipoId })

    const { data, error } = await puedeReportar(ajenoId, sesionId, null)
    expect(error).toBeNull()
    expect(data).toBe(false)
  })

  it('devuelve true para el entrenador del partido', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba()
    const partidoId = await crearPartidoDePrueba({ equipoId, entrenadorId: principalId })

    const { data, error } = await puedeReportar(principalId, null, partidoId)
    expect(error).toBeNull()
    expect(data).toBe(true)
  })

  // Misma regresión del bug #105, rama de partidos: partidos.entrenador_id
  // también puede ser NULL.
  it('devuelve false (no NULL) para un entrenador sin relación con un partido sin entrenador asignado', async () => {
    const ajenoId = await idDe('entrenadorAjeno')
    const equipoId = await crearEquipoDePrueba()
    const partidoId = await crearPartidoDePrueba({ equipoId })

    const { data, error } = await puedeReportar(ajenoId, null, partidoId)
    expect(error).toBeNull()
    expect(data).toBe(false)
  })

  it('devuelve true para una incidencia general, sin sesión ni partido', async () => {
    const ajenoId = await idDe('entrenadorAjeno')
    const { data, error } = await puedeReportar(ajenoId, null, null)
    expect(error).toBeNull()
    expect(data).toBe(true)
  })
})

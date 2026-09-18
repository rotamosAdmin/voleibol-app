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

/** Sesión de prueba insertada directamente con el cliente admin (salta RLS). */
// Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
// duracion_minutos viven ahora en eventos, no en sesiones.
async function crearSesionDePrueba(datos: {
  equipoId: string
  canchaId?: string
  entrenadorAsignadoId?: string | null
  entrenadorRealId?: string | null
  fechaHora?: string
  estado?: 'pendiente' | 'en_curso' | 'finalizada' | 'cancelada'
  duracionMinutos?: number
  balonesRecibidos?: number | null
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
    balones_recibidos: datos.balonesRecibidos ?? null,
  })
  if (error) throw error
  return id
}

// --- Tests -------------------------------------------------------------

describe('actualizar_balones_automatico', () => {
  it('el entrenador asignado/real actualiza los balones recibidos de su propia sesión', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({
      equipoId,
      entrenadorAsignadoId: principalId,
      entrenadorRealId: principalId,
      balonesRecibidos: 5,
    })

    const { error } = await ejecutarComo(principalId, (client) =>
      client.query('select actualizar_balones_automatico($1, $2)', [sesionId, 8])
    )
    expect(error).toBeNull()

    const { data: sesion } = await admin
      .from('sesiones')
      .select('balones_recibidos')
      .eq('id', sesionId)
      .single()
    expect(sesion?.balones_recibidos).toBe(8)
  })

  it('un admin puede actualizar los balones de cualquier sesión', async () => {
    const adminId = await idDe('admin')
    const equipoId = await crearEquipoDePrueba()
    const ajenoId = await idDe('entrenadorAjeno')
    const sesionId = await crearSesionDePrueba({
      equipoId,
      entrenadorAsignadoId: ajenoId,
      entrenadorRealId: ajenoId,
      balonesRecibidos: 5,
    })

    const { error } = await ejecutarComo(adminId, (client) =>
      client.query('select actualizar_balones_automatico($1, $2)', [sesionId, 12])
    )
    expect(error).toBeNull()
  })

  // Regresión del bug #105: si la sesión no tiene aún entrenador
  // asignado/real (ambos NULL, caso normal antes de que alguien la tome),
  // la comparación "columna = auth.uid()" daba NULL y el guard se saltaba.
  it('un entrenador sin relación con la sesión NO puede actualizar sus balones', async () => {
    const ajenoId = await idDe('entrenadorAjeno')
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({ equipoId, balonesRecibidos: 5 })

    const { error } = await ejecutarComo(ajenoId, (client) =>
      client.query('select actualizar_balones_automatico($1, $2)', [sesionId, 99])
    )

    expect(error).not.toBeNull()

    const { data: sesion } = await admin
      .from('sesiones')
      .select('balones_recibidos')
      .eq('id', sesionId)
      .single()
    expect(sesion?.balones_recibidos).toBe(5)
  })

  it('registra el cambio en historial_balones con origen "automatico" y sin usuario', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({
      equipoId,
      entrenadorAsignadoId: principalId,
      entrenadorRealId: principalId,
      balonesRecibidos: 5,
    })

    const { error } = await ejecutarComo(principalId, (client) =>
      client.query('select actualizar_balones_automatico($1, $2)', [sesionId, 8])
    )
    expect(error).toBeNull()

    const { data: historial } = await admin
      .from('historial_balones')
      .select('campo, valor_anterior, valor_nuevo, origen, cambiado_por')
      .eq('sesion_id', sesionId)
      .eq('campo', 'balones_recibidos')
      .single()

    expect(historial?.valor_anterior).toBe(5)
    expect(historial?.valor_nuevo).toBe(8)
    expect(historial?.origen).toBe('automatico')
    expect(historial?.cambiado_por).toBeNull()
  })
})

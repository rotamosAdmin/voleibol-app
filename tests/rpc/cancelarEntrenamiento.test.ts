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

/** Sesión de prueba insertada directamente con el cliente admin (salta RLS
 *  e ignora el trigger de conflicto, que solo se dispara para sesiones
 *  generadas desde un horario recurrente). Con id aleatorio para no chocar
 *  con sesiones de otros tests. */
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

describe('cancelar_entrenamiento', () => {
  it('el entrenador principal cancela una sesión pendiente con un motivo válido', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const sesionId = await crearSesionDePrueba({ equipoId, estado: 'pendiente' })

    const { error } = await ejecutarComo(principalId, (client) =>
      client.query('select cancelar_entrenamiento($1, $2)', [sesionId, 'faltan_jugadores'])
    )
    expect(error).toBeNull()

    // Issue #325 (Fase 3, contract): motivo_cancelacion vive ahora en eventos.
    const { data: sesion } = await admin
      .from('sesiones')
      .select('estado, eventos(motivo_cancelacion)')
      .eq('id', sesionId)
      .single()

    // Regresión directa del bug "motivo en blanco": no basta con que el
    // estado cambie, motivo_cancelacion tiene que quedar relleno también.
    expect(sesion?.estado).toBe('cancelada')
    expect(relacionUna<{ motivo_cancelacion: string | null }>(sesion?.eventos)?.motivo_cancelacion).toBe('faltan_jugadores')
  })

  it('un entrenador sin relación con el equipo NO puede cancelarla', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const ajenoId = await idDe('entrenadorAjeno')
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const sesionId = await crearSesionDePrueba({ equipoId, estado: 'pendiente' })

    const { error } = await ejecutarComo(ajenoId, (client) =>
      client.query('select cancelar_entrenamiento($1, $2)', [sesionId, 'faltan_jugadores'])
    )

    expect(error).not.toBeNull()

    const { data: sesion } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(sesion?.estado).toBe('pendiente')
  })

  it('no se puede cancelar una sesión ya finalizada', async () => {
    const adminId = await idDe('admin')
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({ equipoId, estado: 'finalizada' })

    // Aquí sí usamos el admin a propósito: el caso a probar es la regla de
    // negocio ("no se puede cancelar lo ya finalizado"), no el permiso de
    // quién puede cancelar.
    const { error } = await ejecutarComo(adminId, (client) =>
      client.query('select cancelar_entrenamiento($1, $2)', [sesionId, 'faltan_jugadores'])
    )

    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/ya finalizado/i)
  })

  it('resuelve la incidencia de conflicto_horario abierta de la sesión al cancelarla', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const sesionId = await crearSesionDePrueba({ equipoId, estado: 'pendiente' })

    const { data: incidencia, error: errorIncidencia } = await admin
      .from('incidencias')
      .insert({
        sesion_id: sesionId,
        tipo: 'conflicto_horario',
        descripcion: 'Conflicto de prueba',
        estado: 'abierta',
      })
      .select('id')
      .single()
    expect(errorIncidencia).toBeNull()

    const { error } = await ejecutarComo(principalId, (client) =>
      client.query('select cancelar_entrenamiento($1, $2)', [sesionId, 'faltan_jugadores'])
    )
    expect(error).toBeNull()

    const { data: incidenciaActualizada } = await admin
      .from('incidencias')
      .select('estado, operacion_id')
      .eq('id', incidencia!.id)
      .single()

    expect(incidenciaActualizada?.estado).toBe('resuelta')

    // Techdebt #332: cancelar_entrenamiento() no cambia — es
    // registrar_resolucion_incidencia() quien propaga la resolución a la
    // fila de "operaciones" correspondiente en cada UPDATE de estado.
    const { data: operacion } = await admin
      .from('operaciones')
      .select('estado, resuelta_en')
      .eq('id', incidenciaActualizada?.operacion_id)
      .single()
    expect(operacion?.estado).toBe('resuelta')
    expect(operacion?.resuelta_en).not.toBeNull()
  })

  // Regresión del bugfix #146: un entrenamiento terminado (inicio +
  // duración ya pasados) se queda como esté, aunque siga 'pendiente'
  // porque el cierre automático no lo ha finalizado.
  it('bugfix #146: no se puede cancelar un entrenamiento que ya ha terminado', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const sesionId = await crearSesionDePrueba({
      equipoId,
      estado: 'pendiente',
      fechaHora: new Date(Date.now() - 3 * 60 * 60_000).toISOString(),
      duracionMinutos: 90,
    })

    const { error } = await ejecutarComo(principalId, (client) =>
      client.query('select cancelar_entrenamiento($1, $2)', [sesionId, 'faltan_jugadores'])
    )

    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/ya ha terminado/i)

    const { data: sesion } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(sesion?.estado).toBe('pendiente')
  })

  it('bugfix #146: sí se puede cancelar un entrenamiento en curso (empezado y sin terminar)', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const sesionId = await crearSesionDePrueba({
      equipoId,
      estado: 'en_curso',
      fechaHora: new Date(Date.now() - 60 * 60_000).toISOString(),
      duracionMinutos: 90,
    })

    const { error } = await ejecutarComo(principalId, (client) =>
      client.query('select cancelar_entrenamiento($1, $2)', [sesionId, 'problema_pabellon'])
    )
    expect(error).toBeNull()

    const { data: sesion } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(sesion?.estado).toBe('cancelada')
  })
})

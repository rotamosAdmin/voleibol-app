import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { clienteComo } from '../setup/clienteComo'

// --- Ayudas locales a este fichero -----------------------------------
// (Se repiten, con pequeñas variaciones, en los otros tests de tests/rpc/
// a propósito: cada fichero es autocontenido, como pide la historia.)

// Cancha fija creada por supabase/seed.sql. Válida aquí porque este
// fichero no depende de solapamientos de horario.
const CANCHA_SEED_ID = '00000000-0000-0000-0000-000000000002'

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
  return id
}

/** Sesión de prueba insertada directamente con el cliente admin (salta RLS
 *  e ignora el trigger de conflicto, que solo se dispara para sesiones
 *  generadas desde un horario recurrente). Con id aleatorio para no chocar
 *  con sesiones de otros tests. */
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
  const { error } = await admin.from('sesiones').insert({
    id,
    equipo_id: datos.equipoId,
    cancha_id: datos.canchaId ?? CANCHA_SEED_ID,
    entrenador_asignado_id: datos.entrenadorAsignadoId ?? null,
    entrenador_real_id: datos.entrenadorRealId ?? null,
    fecha_hora: datos.fechaHora ?? new Date().toISOString(),
    estado: datos.estado ?? 'pendiente',
    duracion_minutos: datos.duracionMinutos ?? 90,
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

    const cliente = await clienteComo('entrenadorPrincipal')
    const { error } = await cliente.rpc('cancelar_entrenamiento', {
      p_sesion_id: sesionId,
      p_motivo: 'faltan_jugadores',
    })
    expect(error).toBeNull()

    const { data: sesion } = await admin
      .from('sesiones')
      .select('estado, motivo_cancelacion')
      .eq('id', sesionId)
      .single()

    // Regresión directa del bug "motivo en blanco": no basta con que el
    // estado cambie, motivo_cancelacion tiene que quedar relleno también.
    expect(sesion?.estado).toBe('cancelada')
    expect(sesion?.motivo_cancelacion).toBe('faltan_jugadores')
  })

  it('un entrenador sin relación con el equipo NO puede cancelarla', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: principalId })
    const sesionId = await crearSesionDePrueba({ equipoId, estado: 'pendiente' })

    const cliente = await clienteComo('entrenadorAjeno')
    const { error } = await cliente.rpc('cancelar_entrenamiento', {
      p_sesion_id: sesionId,
      p_motivo: 'faltan_jugadores',
    })

    expect(error).not.toBeNull()

    const { data: sesion } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(sesion?.estado).toBe('pendiente')
  })

  it('no se puede cancelar una sesión ya finalizada', async () => {
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({ equipoId, estado: 'finalizada' })

    // Aquí sí usamos el cliente admin a propósito: el caso a probar es la
    // regla de negocio ("no se puede cancelar lo ya finalizado"), no el
    // permiso de quién puede cancelar.
    const cliente = await clienteComo('admin')
    const { error } = await cliente.rpc('cancelar_entrenamiento', {
      p_sesion_id: sesionId,
      p_motivo: 'faltan_jugadores',
    })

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

    const cliente = await clienteComo('entrenadorPrincipal')
    const { error } = await cliente.rpc('cancelar_entrenamiento', {
      p_sesion_id: sesionId,
      p_motivo: 'faltan_jugadores',
    })
    expect(error).toBeNull()

    const { data: incidenciaActualizada } = await admin
      .from('incidencias')
      .select('estado')
      .eq('id', incidencia!.id)
      .single()

    expect(incidenciaActualizada?.estado).toBe('resuelta')
  })
})

import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Regresión de la techdebt #150: registrar_cambio_balones() solo llama a
// app_current_user_id() en la rama "manual" (case when v_origen =
// 'automatico' then null else app_current_user_id() end).
// tests/rpc/actualizarBalonesAutomatico.test.ts solo ejercita la rama
// 'automatico' (vía la RPC del mismo nombre), así que la rama manual no
// tenía ningún test propio — se dispara con un UPDATE directo de
// balones_perdidos, el mismo camino que usa la app (lib/db/conTransaccion(),
// no ya un cliente JWT — techdebt #157).

// --- Ayudas locales a este fichero -----------------------------------
// (Se repiten, con pequeñas variaciones, en los otros tests de tests/rpc/
// a propósito: cada fichero es autocontenido, como pide la historia.)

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

async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  if (error) throw error
  return limpieza.equipo(id)
}

// Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
// duracion_minutos viven ahora en eventos, no en sesiones — hace falta
// crear primero el evento y solo luego la sesión, con su evento_id.
async function crearSesionDePrueba(datos: {
  equipoId: string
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
    entrenador_asignado_id: datos.entrenadorRealId ?? null,
    entrenador_real_id: datos.entrenadorRealId ?? null,
    estado: 'pendiente',
  })
  if (error) throw error
  return id
}

describe('registrar_cambio_balones (origen manual)', () => {
  it('un entrenador que actualiza balones_perdidos directamente (sin RPC) queda registrado con su propio id', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({ equipoId, entrenadorRealId: principalId })

    const { error } = await ejecutarComo(principalId, (client) =>
      client.query('update sesiones set balones_perdidos = $1 where id = $2', [3, sesionId])
    )
    expect(error).toBeNull()

    const { data: historial } = await admin
      .from('historial_balones')
      .select('valor_anterior, valor_nuevo, origen, cambiado_por')
      .eq('sesion_id', sesionId)
      .eq('campo', 'balones_perdidos')
      .single()

    expect(historial?.valor_anterior).toBe(0)
    expect(historial?.valor_nuevo).toBe(3)
    expect(historial?.origen).toBe('manual')
    expect(historial?.cambiado_por).toBe(principalId)
  })

  it('un admin que actualiza balones directamente (sin ser quien lleva la sesión) queda registrado con su propio id', async () => {
    const adminId = await idDe('admin')
    const ajenoId = await idDe('entrenadorAjeno')
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({ equipoId, entrenadorRealId: ajenoId })

    const { error } = await ejecutarComo(adminId, (client) =>
      client.query('update sesiones set balones_perdidos = $1 where id = $2', [5, sesionId])
    )
    expect(error).toBeNull()

    const { data: historial } = await admin
      .from('historial_balones')
      .select('origen, cambiado_por')
      .eq('sesion_id', sesionId)
      .eq('campo', 'balones_perdidos')
      .single()

    expect(historial?.origen).toBe('manual')
    expect(historial?.cambiado_por).toBe(adminId)
  })
})

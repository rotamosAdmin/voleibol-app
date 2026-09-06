import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { clienteComo } from '../setup/clienteComo'

// Regresión de la techdebt #150: registrar_cambio_balones() solo llama a
// auth.uid() en la rama "manual" (case when v_origen = 'automatico' then
// null else auth.uid() end). tests/rpc/actualizarBalonesAutomatico.test.ts
// solo ejercita la rama 'automatico' (vía la RPC del mismo nombre), así que
// la rama con auth.uid() no tenía ningún test — se dispara con un
// .update() directo de balones_perdidos, el mismo camino que usa la app
// (ver docs/DATABASE.md, GRANT UPDATE por columna).

// --- Ayudas locales a este fichero -----------------------------------
// (Se repiten, con pequeñas variaciones, en los otros tests de tests/rpc/
// a propósito: cada fichero es autocontenido, como pide la historia.)

const CANCHA_SEED_ID = '00000000-0000-0000-0000-000000000002'

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('perfiles').select('id').eq('email', email).single()
  if (error || !data) {
    throw new Error(`No se encontró el perfil de prueba "${usuario}" (${email}): ${error?.message}`)
  }
  return data.id as string
}

async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  if (error) throw error
  return id
}

async function crearSesionDePrueba(datos: {
  equipoId: string
  entrenadorRealId?: string | null
}): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('sesiones').insert({
    id,
    equipo_id: datos.equipoId,
    cancha_id: CANCHA_SEED_ID,
    entrenador_asignado_id: datos.entrenadorRealId ?? null,
    entrenador_real_id: datos.entrenadorRealId ?? null,
    fecha_hora: new Date().toISOString(),
    estado: 'pendiente',
    duracion_minutos: 90,
  })
  if (error) throw error
  return id
}

describe('registrar_cambio_balones (origen manual)', () => {
  it('un entrenador que actualiza balones_perdidos directamente (sin RPC) queda registrado con su propio id', async () => {
    const principalId = await idDe('entrenadorPrincipal')
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({ equipoId, entrenadorRealId: principalId })

    const cliente = await clienteComo('entrenadorPrincipal')
    const { error } = await cliente.from('sesiones').update({ balones_perdidos: 3 }).eq('id', sesionId)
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

    const cliente = await clienteComo('admin')
    const { error } = await cliente.from('sesiones').update({ balones_perdidos: 5 }).eq('id', sesionId)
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

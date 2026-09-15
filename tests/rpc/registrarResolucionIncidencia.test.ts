import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Regresión de la techdebt #150: registrar_resolucion_incidencia() solo
// llama a app_current_user_id() en la rama "manual" (case when v_origen =
// 'automatico' then null else app_current_user_id() end) — la resolución
// que dispara el botón "Marcar resuelta" de /admin/incidencias vía un
// UPDATE directo (lib/db/conTransaccion(), no ya un cliente JWT — techdebt
// #157), sin pasar por ninguna RPC que fije app.origen_incidencia. Ninguna
// función de tests/rpc/ ejercitaba esta rama (cancelarEntrenamiento.test.ts
// solo dispara la rama 'automatico').

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) {
    throw new Error(`No se encontró el perfil de prueba "${usuario}" (${email}): ${error?.message}`)
  }
  return data.id as string
}

const PABELLON_SEED_ID = '00000000-0000-0000-0000-000000000001'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

/** Incidencia general de prueba (sin sesión ni partido, ligada a un pabellón). */
async function crearIncidenciaDePrueba(): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('incidencias').insert({
    id,
    pabellon_id: PABELLON_SEED_ID,
    tipo: 'otra',
    descripcion: 'Incidencia de prueba',
    estado: 'abierta',
  })
  if (error) throw error
  return limpieza.incidencia(id)
}

describe('registrar_resolucion_incidencia (origen manual)', () => {
  it('un admin que resuelve una incidencia directamente queda registrado como resuelta_por', async () => {
    const adminId = await idDe('admin')
    const incidenciaId = await crearIncidenciaDePrueba()

    const { error } = await ejecutarComo(adminId, (client) =>
      client.query("update incidencias set estado = 'resuelta' where id = $1", [incidenciaId])
    )
    expect(error).toBeNull()

    const { data: incidencia } = await admin
      .from('incidencias')
      .select('resuelta_por, resuelta_en')
      .eq('id', incidenciaId)
      .single()

    expect(incidencia?.resuelta_por).toBe(adminId)
    expect(incidencia?.resuelta_en).not.toBeNull()
  })

  it('reabrir una incidencia ya resuelta limpia resuelta_en y resuelta_por', async () => {
    const adminId = await idDe('admin')
    const incidenciaId = await crearIncidenciaDePrueba()

    await ejecutarComo(adminId, (client) =>
      client.query("update incidencias set estado = 'resuelta' where id = $1", [incidenciaId])
    )
    const { error } = await ejecutarComo(adminId, (client) =>
      client.query("update incidencias set estado = 'abierta' where id = $1", [incidenciaId])
    )
    expect(error).toBeNull()

    const { data: incidencia } = await admin
      .from('incidencias')
      .select('resuelta_por, resuelta_en')
      .eq('id', incidenciaId)
      .single()

    expect(incidencia?.resuelta_por).toBeNull()
    expect(incidencia?.resuelta_en).toBeNull()
  })
})

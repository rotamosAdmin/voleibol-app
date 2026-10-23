import { describe, it, expect, afterAll } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { leerIncidencia, sembrarIncidencia } from '../setup/incidenciasDePrueba'

// Regresión de la techdebt #150: registrar_resolucion_incidencia() solo
// llama a app_current_user_id() en la rama "manual" (case when v_origen =
// 'automatico' then null else app_current_user_id() end) — la resolución
// que dispara el botón "Marcar resuelta" de /admin/operaciones vía un
// UPDATE directo sobre "operaciones" (lib/db/conTransaccion()), sin pasar
// por ninguna RPC que fije app.origen_incidencia. Ninguna función de
// tests/rpc/ ejercitaba esta rama (cancelarEntrenamiento.test.ts solo
// dispara la rama 'automatico').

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
async function crearIncidenciaDePrueba(descripcion = 'Incidencia de prueba'): Promise<string> {
  return limpieza.incidencia(await sembrarIncidencia({ pabellonId: PABELLON_SEED_ID, tipo: 'otra', descripcion }))
}

describe('registrar_resolucion_incidencia (origen manual)', () => {
  it('un admin que resuelve una incidencia directamente queda registrado como resuelta_por', async () => {
    const adminId = await idDe('admin')
    const incidenciaId = await crearIncidenciaDePrueba()

    const { error } = await ejecutarComo(adminId, (client) =>
      client.query("update operaciones set estado = 'resuelta' where id = $1", [incidenciaId])
    )
    expect(error).toBeNull()

    const incidencia = await leerIncidencia({ id: incidenciaId })

    expect(incidencia?.resuelta_por).toBe(adminId)
    expect(incidencia?.resuelta_en).not.toBeNull()
  })

  it('reabrir una incidencia ya resuelta limpia resuelta_en y resuelta_por', async () => {
    const adminId = await idDe('admin')
    const incidenciaId = await crearIncidenciaDePrueba()

    await ejecutarComo(adminId, (client) =>
      client.query("update operaciones set estado = 'resuelta' where id = $1", [incidenciaId])
    )
    const { error } = await ejecutarComo(adminId, (client) =>
      client.query("update operaciones set estado = 'abierta' where id = $1", [incidenciaId])
    )
    expect(error).toBeNull()

    const incidencia = await leerIncidencia({ id: incidenciaId })

    expect(incidencia?.resuelta_por).toBeNull()
    expect(incidencia?.resuelta_en).toBeNull()
  })

  it('solo se aplica a las incidencias: una tarea resuelta a mano no gana resuelta_por', async () => {
    const adminId = await idDe('admin')
    const { data: tarea, error: errorAlta } = await admin
      .from('operaciones')
      .insert({ tipo: 'tarea', area_responsable: 'Administración', descripcion: 'Tarea 996', creador_id: adminId })
      .select('id')
      .single()
    if (errorAlta || !tarea) throw errorAlta
    limpieza.operacion(tarea.id)

    await ejecutarComo(adminId, (client) => client.query("update operaciones set estado = 'resuelta' where id = $1", [tarea.id]))

    const { data } = await admin.from('operaciones').select('resuelta_por, resuelta_en').eq('id', tarea.id).single()
    expect(data?.resuelta_por).toBeNull()
    expect(data?.resuelta_en).toBeNull()
  })
})

// Una incidencia es su operación más el detalle de "incidencias", con el
// mismo id (techdebt #996).
describe('alta y borrado de una incidencia', () => {
  it('crear_incidencia() crea la operación y el detalle con el mismo id', async () => {
    const incidenciaId = await crearIncidenciaDePrueba()

    const incidencia = await leerIncidencia({ id: incidenciaId })
    expect(incidencia.operacion_id).toBe(incidenciaId)

    const { data: operacion } = await admin
      .from('operaciones')
      .select('id, tipo, descripcion, estado, pabellon_id, area_responsable')
      .eq('id', incidenciaId)
      .single()
    expect(operacion?.tipo).toBe('incidencia')
    expect(operacion?.descripcion).toBe('Incidencia de prueba')
    expect(operacion?.estado).toBe('abierta')
    expect(operacion?.pabellon_id).toBe(PABELLON_SEED_ID)
    expect(operacion?.area_responsable).toBe('Administración')
  })

  it('borrar la operación se lleva el detalle de la incidencia (sin quedar huérfano)', async () => {
    const id = await crearIncidenciaDePrueba('Incidencia de prueba para borrar')

    const { error: errorBorrado } = await admin.from('operaciones').delete().eq('id', id)
    expect(errorBorrado).toBeNull()

    const { data: detalle } = await admin.from('incidencias').select('id').eq('id', id).maybeSingle()
    expect(detalle).toBeNull()
  })
})

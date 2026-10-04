import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerOperacionesPendientes } from '@/lib/resumen/obtenerOperacionesPendientes'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data } = await admin.from('usuarios').select('id').eq('email', email).single()
  return data!.id as string
}

// Mismo patrón que operacionesActions.test.ts: el trigger
// crear_operacion_para_incidencia() crea la fila de "operaciones" al insertar
// en "incidencias".
async function crearIncidenciaAbierta(): Promise<void> {
  const pabellonId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  limpieza.pabellon(pabellonId)

  const { data, error } = await admin
    .from('incidencias')
    .insert({ pabellon_id: pabellonId, tipo: 'otra', descripcion: 'Incidencia de prueba' })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la incidencia de prueba: ${error?.message}`)
  limpieza.incidencia(data.id as string)
}

// tarea/alerta/solicitud no cuelgan de ninguna otra tabla (issue #334) — se
// insertan directamente en "operaciones", igual que ya hace
// operacionesActions.test.ts para tarea.
async function crearOperacionDirecta(tipo: 'tarea' | 'alerta' | 'solicitud', estado: 'abierta' | 'resuelta' = 'abierta'): Promise<void> {
  const { data, error } = await admin
    .from('operaciones')
    .insert({ tipo, estado, area_responsable: 'Administración', descripcion: `${tipo} de prueba` })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la operación de prueba: ${error?.message}`)
  limpieza.operacion(data.id as string)
}

describe('obtenerOperacionesPendientes', () => {
  it('sin usuarioId, no consulta nada y devuelve el conteo vacío', async () => {
    const { conteo, error } = await obtenerOperacionesPendientes(undefined)
    expect(conteo).toEqual({ incidencia: 0, alerta: 0, solicitud: 0, tarea: 0 })
    expect(error).toBeNull()
  })

  it('un entrenador (no admin) no puede consultarlo', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const { conteo, error } = await obtenerOperacionesPendientes(idPrincipal)
    expect(conteo).toEqual({ incidencia: 0, alerta: 0, solicitud: 0, tarea: 0 })
    expect(error).toBeTruthy()
  })

  it('cuenta las abiertas por tipo e ignora las resueltas', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')

    await crearIncidenciaAbierta()
    await crearOperacionDirecta('alerta')
    await crearOperacionDirecta('solicitud')
    await crearOperacionDirecta('tarea')
    await crearOperacionDirecta('tarea')
    await crearOperacionDirecta('tarea', 'resuelta')

    const { conteo, error } = await obtenerOperacionesPendientes(idAdmin)

    expect(error).toBeNull()
    expect(conteo.incidencia).toBeGreaterThanOrEqual(1)
    expect(conteo.alerta).toBeGreaterThanOrEqual(1)
    expect(conteo.solicitud).toBeGreaterThanOrEqual(1)
    expect(conteo.tarea).toBeGreaterThanOrEqual(2)
  })
})

// Feature #603: el director técnico solo cuenta las operaciones que ve en la
// bandeja (lib/operaciones/visibilidad.ts).
describe('obtenerOperacionesPendientes (director técnico)', () => {
  async function crearTareaAbierta(area: string): Promise<void> {
    const { data } = await admin
      .from('operaciones')
      .insert({ tipo: 'tarea', area_responsable: area, descripcion: 'tarea de prueba' })
      .select('id')
      .single()
    limpieza.operacion(data!.id as string)
  }

  it('cuenta las de Dirección Técnica, no las de otras áreas', async () => {
    const idDirector = await idPerfilPorEmail('director-tecnico@test.local')
    const { conteo: antes } = await obtenerOperacionesPendientes(idDirector)

    await crearTareaAbierta('Administración')
    await crearTareaAbierta('Dirección Técnica')

    const { conteo, error } = await obtenerOperacionesPendientes(idDirector)
    expect(error).toBeNull()
    expect(conteo.tarea).toBe(antes.tarea + 1)
  })
})

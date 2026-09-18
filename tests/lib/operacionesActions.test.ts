import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { reasignarOperacion, obtenerHistorialOperacion } from '@/app/admin/operaciones/actions'
import { accionComo } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Feature #333 (Fase 4, análisis #239): bandeja central de Operaciones.
// `historial_operaciones_responsable` existe desde la #331 sin ninguna
// función que la usara — estos tests cubren la primera escritura real
// (reasignarOperacion) y su lectura (obtenerHistorialOperacion).

async function crearOperacionDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  limpieza.pabellon(pabellonId)

  // crear_operacion_para_incidencia() (trigger BEFORE INSERT, issue #332)
  // crea la fila de "operaciones" en el mismo INSERT, con el mismo id —
  // borrar_operacion_de_incidencia() (trigger AFTER DELETE) la borra junto
  // con la incidencia, y el FK CASCADE se lleva el historial detrás.
  const { data, error } = await admin
    .from('incidencias')
    .insert({ pabellon_id: pabellonId, tipo: 'otra', descripcion: 'Prueba bandeja operaciones' })
    .select('id, operacion_id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la incidencia de prueba: ${error?.message}`)
  limpieza.incidencia(data.id as string)
  return data.operacion_id as string
}

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return data.id as string
}

describe('reasignarOperacion', () => {
  it('un admin puede cambiar el área responsable y el responsable, dejando rastro en el historial', async () => {
    const operacionId = await crearOperacionDePrueba()
    const idAdmin = await idPerfilPorEmail('admin@test.local')

    const { data: antes } = await admin.from('operaciones').select('area_responsable, responsable_id').eq('id', operacionId).single()
    expect(antes?.area_responsable).toBe('Administración')
    expect(antes?.responsable_id).toBeNull()

    const resultado = await accionComo('admin', () => reasignarOperacion(operacionId, 'Material', idAdmin))
    expect(resultado).toEqual({ ok: true })

    const { data: despues } = await admin.from('operaciones').select('area_responsable, responsable_id').eq('id', operacionId).single()
    expect(despues?.area_responsable).toBe('Material')
    expect(despues?.responsable_id).toBe(idAdmin)

    const historial = await accionComo('admin', () => obtenerHistorialOperacion(operacionId))
    expect(historial).toHaveLength(1)
    expect(historial[0].areaAnterior).toBe('Administración')
    expect(historial[0].areaNueva).toBe('Material')
    expect(historial[0].responsableAnteriorNombre).toBeNull()
    expect(historial[0].responsableNuevoNombre).toBe('admin@test.local')
    expect(historial[0].cambiadoPorNombre).toBe('admin@test.local')
  })

  it('reasignar a "Sin asignar" deja responsable_id en null', async () => {
    const operacionId = await crearOperacionDePrueba()
    const idAdmin = await idPerfilPorEmail('admin@test.local')

    await accionComo('admin', () => reasignarOperacion(operacionId, 'Material', idAdmin))
    const resultado = await accionComo('admin', () => reasignarOperacion(operacionId, 'Material', null))
    expect(resultado).toEqual({ ok: true })

    const { data } = await admin.from('operaciones').select('responsable_id').eq('id', operacionId).single()
    expect(data?.responsable_id).toBeNull()

    const historial = await accionComo('admin', () => obtenerHistorialOperacion(operacionId))
    expect(historial).toHaveLength(2)
  })

  it('un entrenador (no admin) NO puede reasignar', async () => {
    const operacionId = await crearOperacionDePrueba()

    const resultado = await accionComo('entrenadorPrincipal', () => reasignarOperacion(operacionId, 'Material', null))
    expect(resultado).toEqual({ ok: false, error: 'Solo un administrador puede hacer esto.' })

    const { data } = await admin.from('operaciones').select('area_responsable').eq('id', operacionId).single()
    expect(data?.area_responsable).toBe('Administración')
  })

  it('sin sesión de usuario devuelve "No autenticado"', async () => {
    const resultado = await almacenCookiePeticion.run('', () => reasignarOperacion(randomUUID(), 'Material', null))
    expect(resultado).toEqual({ ok: false, error: 'No autenticado' })
  })
})

describe('obtenerHistorialOperacion', () => {
  it('un entrenador (no admin) no ve el historial', async () => {
    const operacionId = await crearOperacionDePrueba()
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    await accionComo('admin', () => reasignarOperacion(operacionId, 'Material', idAdmin))

    const historial = await accionComo('entrenadorPrincipal', () => obtenerHistorialOperacion(operacionId))
    expect(historial).toEqual([])
  })
})

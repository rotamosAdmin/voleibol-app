import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { contextoDeCompeticion, contextoDeTemporada, enlaceSiFaltanDatos } from '@/lib/competiciones/contextoOrganizador'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Feature #751: datos del club de un organizador en una temporada, con los
// que se construyen FMVBAdapter/RFEVBAdapter en vez de variables de entorno.
const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function proveedorId(code: string): Promise<string> {
  const { data, error } = await admin.from('proveedores_competicion').select('id').eq('code', code).single()
  if (error || !data) throw new Error(`No se pudo obtener el proveedor '${code}': ${error?.message}`)
  return data.id as string
}

async function crearTemporada(): Promise<{ id: string; nombre: string }> {
  const id = limpieza.temporada(randomUUID())
  const nombre = `Temporada de prueba ${id}`
  const { error } = await admin
    .from('temporadas')
    .insert({ id, nombre, fecha_inicio: '2031-09-01', fecha_fin: '2032-06-30', activa: false })
  if (error) throw new Error(`No se pudo crear la temporada de prueba: ${error.message}`)
  return { id, nombre }
}

async function crearCompeticion(temporadaId: string, proveedor: string): Promise<string> {
  const equipoId = limpieza.equipo(randomUUID())
  await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}`, temporada_id: temporadaId })
  const { data, error } = await admin
    .from('competiciones')
    .insert({ equipo_id: equipoId, proveedor_id: proveedor, external_id: randomUUID(), temporada_externa: '2031-2032' })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la competición de prueba: ${error?.message}`)
  return limpieza.competicion(data.id as string)
}

describe('contextoDeCompeticion', () => {
  it('devuelve la temporada del equipo, el nombre del proveedor y su configuración en esa temporada', async () => {
    const temporada = await crearTemporada()
    await limpieza.organizador('rfevb', { clubId: '9371', gruposIds: ['226', '87'] }, temporada.id)
    const competicionId = await crearCompeticion(temporada.id, await proveedorId('rfevb'))

    const contexto = await conTransaccionPropietario((client) => contextoDeCompeticion(client, competicionId))

    expect(contexto).toEqual({
      temporada: temporada,
      proveedorNombre: 'RFEVB',
      configuracion: { clubId: '9371', gruposIds: ['226', '87'] },
    })
  })

  it('con el organizador sin habilitar en la temporada, la configuración es null', async () => {
    const temporada = await crearTemporada()
    const competicionId = await crearCompeticion(temporada.id, await proveedorId('fmvb'))

    const contexto = await conTransaccionPropietario((client) => contextoDeCompeticion(client, competicionId))

    expect(contexto?.temporada).toEqual(temporada)
    expect(contexto?.configuracion).toBeNull()
  })

  it('una competición inexistente devuelve null', async () => {
    expect(await conTransaccionPropietario((client) => contextoDeCompeticion(client, randomUUID()))).toBeNull()
  })
})

describe('contextoDeTemporada', () => {
  it('con una temporada concreta, su configuración del proveedor', async () => {
    const temporada = await crearTemporada()
    await limpieza.organizador('fmvb', { clubId: '21' }, temporada.id)

    const contexto = await conTransaccionPropietario(async (client) => contextoDeTemporada(client, temporada.id, await proveedorId('fmvb')))

    expect(contexto).toEqual({ temporada, proveedorNombre: 'FMVB', configuracion: { clubId: '21' } })
  })

  it('sin temporada, la activa', async () => {
    const { data: activa } = await admin.from('temporadas').select('id, nombre').eq('activa', true).single()

    const contexto = await conTransaccionPropietario(async (client) => contextoDeTemporada(client, null, await proveedorId('fmvb')))

    expect(contexto?.temporada).toEqual(activa)
  })

  it('una temporada inexistente devuelve null', async () => {
    const contexto = await conTransaccionPropietario(async (client) => contextoDeTemporada(client, randomUUID(), await proveedorId('fmvb')))
    expect(contexto).toBeNull()
  })
})

describe('enlaceSiFaltanDatos', () => {
  const temporada = { id: 't1', nombre: '2026/2027' }

  it('enlaza a la temporada si el organizador no está habilitado o le faltan datos', () => {
    expect(enlaceSiFaltanDatos('fmvb', { temporada, proveedorNombre: 'FMVB', configuracion: null })).toBe('/admin/temporadas/t1')
    expect(enlaceSiFaltanDatos('rfevb', { temporada, proveedorNombre: 'RFEVB', configuracion: { clubId: '9371' } })).toBe('/admin/temporadas/t1')
  })

  it('sin enlace si no falta nada, si el adaptador no pide datos o si no hay contexto', () => {
    expect(enlaceSiFaltanDatos('fmvb', { temporada, proveedorNombre: 'FMVB', configuracion: { clubId: '21' } })).toBeUndefined()
    expect(enlaceSiFaltanDatos('manual', { temporada, proveedorNombre: 'Manual', configuracion: null })).toBeUndefined()
    expect(enlaceSiFaltanDatos('fmvb', null)).toBeUndefined()
  })
})

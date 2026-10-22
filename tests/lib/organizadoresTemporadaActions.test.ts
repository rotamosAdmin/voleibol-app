import { randomUUID } from 'node:crypto'
import { refresh } from 'next/cache'
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { crearTemporada, actualizarTemporada, obtenerOrganizadoresParaNuevaTemporada } from '@/app/admin/temporadas/actions'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #750: organizadores de la temporada (`temporada_organizadores`),
// guardados con el alta/edición de la temporada. Las filas caen en cascada
// al borrar la temporada de prueba.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

let FMVB: string
let RFEVB: string
let MANUAL: string

beforeAll(async () => {
  const { data, error } = await admin.from('proveedores_competicion').select('id, code').in('code', ['fmvb', 'rfevb', 'manual'])
  if (error || !data) throw new Error(`No se encontraron los proveedores sembrados: ${error?.message}`)
  const idDe = (code: string) => {
    const fila = data.find((p) => p.code === code)
    if (!fila) throw new Error(`Falta el proveedor sembrado "${code}"`)
    return fila.id as string
  }
  FMVB = idDe('fmvb')
  RFEVB = idDe('rfevb')
  MANUAL = idDe('manual')
})

async function crearTemporadaDePrueba(fechaInicio = '2030-09-01', fechaFin = '2031-06-30'): Promise<string> {
  const { data, error } = await admin
    .from('temporadas')
    .insert({ nombre: `Temporada de prueba ${randomUUID()}`, fecha_inicio: fechaInicio, fecha_fin: fechaFin, activa: false })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la temporada de prueba: ${error?.message}`)
  return limpieza.temporada(data.id as string)
}

async function organizadoresDe(temporadaId: string): Promise<Record<string, unknown>> {
  const { data, error } = await admin.from('temporada_organizadores').select('proveedor_id, configuracion').eq('temporada_id', temporadaId)
  if (error) throw error
  return Object.fromEntries((data ?? []).map((o) => [o.proveedor_id as string, o.configuracion]))
}

async function datosDe(temporadaId: string) {
  const { data } = await admin.from('temporadas').select('nombre, fecha_inicio, fecha_fin').eq('id', temporadaId).single()
  return { nombre: data!.nombre as string, inicio: data!.fecha_inicio as string, fin: data!.fecha_fin as string }
}

async function actualizarOrganizadores(temporadaId: string, organizadores: Parameters<typeof actualizarTemporada>[4]) {
  const { nombre, inicio, fin } = await datosDe(temporadaId)
  return accionComo('admin', () => actualizarTemporada(temporadaId, nombre, inicio, fin, organizadores))
}

describe('organizadores de la temporada (feature #750)', () => {
  it('la selección se guarda normalizada y se recupera; deseleccionar borra la fila', async () => {
    const temporadaId = await crearTemporadaDePrueba()

    const guardado = await actualizarOrganizadores(temporadaId, [
      { proveedorId: FMVB, configuracion: { clubId: ' 21 ' } },
      { proveedorId: RFEVB, configuracion: { clubId: '9371', gruposIds: ['226', '87', '226'] } },
      { proveedorId: MANUAL, configuracion: {} },
    ])
    expect(guardado).toEqual({ ok: true })
    expect(await organizadoresDe(temporadaId)).toEqual({
      [FMVB]: { clubId: '21' },
      [RFEVB]: { clubId: '9371', gruposIds: ['226', '87'] },
      [MANUAL]: {},
    })

    const sinRfevb = await actualizarOrganizadores(temporadaId, [
      { proveedorId: FMVB, configuracion: { clubId: '21' } },
      { proveedorId: MANUAL, configuracion: {} },
    ])
    expect(sinRfevb).toEqual({ ok: true })
    expect(Object.keys(await organizadoresDe(temporadaId)).sort()).toEqual([FMVB, MANUAL].sort())
  })

  it('sin `organizadores`, actualizarTemporada no los toca', async () => {
    const temporadaId = await crearTemporadaDePrueba()
    await actualizarOrganizadores(temporadaId, [{ proveedorId: FMVB, configuracion: { clubId: '21' } }])

    const { nombre, inicio, fin } = await datosDe(temporadaId)
    vi.mocked(refresh).mockClear()
    const resultado = await accionComo('admin', () => actualizarTemporada(temporadaId, `${nombre} bis`, inicio, fin))
    expect(resultado).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalled()
    expect(await organizadoresDe(temporadaId)).toEqual({ [FMVB]: { clubId: '21' } })
  })

  it('valida los campos que declara cada adaptador y no guarda nada si alguno falla', async () => {
    const temporadaId = await crearTemporadaDePrueba()

    const sinGrupos = await actualizarOrganizadores(temporadaId, [{ proveedorId: RFEVB, configuracion: { clubId: '9371' } }])
    expect(sinGrupos.ok).toBe(false)
    if (!sinGrupos.ok) expect(sinGrupos.error).toMatch(/^RFEVB: Indica ids de grupo/)

    const conLetras = await actualizarOrganizadores(temporadaId, [{ proveedorId: FMVB, configuracion: { clubId: '21a' } }])
    expect(conLetras.ok).toBe(false)
    if (!conLetras.ok) expect(conLetras.error).toMatch(/Solo números/)

    expect(await organizadoresDe(temporadaId)).toEqual({})
  })

  it('conserva un organizador heredado sin datos si no se cambia (la migración los habilita vacíos)', async () => {
    const temporadaId = await crearTemporadaDePrueba()
    const { error } = await admin.from('temporada_organizadores').insert({ temporada_id: temporadaId, proveedor_id: FMVB })
    if (error) throw error

    const resultado = await actualizarOrganizadores(temporadaId, [{ proveedorId: FMVB, configuracion: {} }])
    expect(resultado).toEqual({ ok: true })
    expect(await organizadoresDe(temporadaId)).toEqual({ [FMVB]: {} })
  })

  it('no deja deshabilitar un organizador con competiciones en la temporada', async () => {
    const temporadaId = await crearTemporadaDePrueba()
    await actualizarOrganizadores(temporadaId, [{ proveedorId: MANUAL, configuracion: {} }])

    const equipoId = randomUUID()
    const { error: errorEquipo } = await admin
      .from('equipos')
      .insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}`, temporada_id: temporadaId })
    if (errorEquipo) throw errorEquipo
    limpieza.equipo(equipoId)

    const competicionId = randomUUID()
    const { error: errorCompeticion } = await admin
      .from('competiciones')
      .insert({ id: competicionId, equipo_id: equipoId, proveedor_id: MANUAL, external_id: `prueba-${competicionId}` })
    if (errorCompeticion) throw errorCompeticion
    limpieza.competicion(competicionId)

    const resultado = await actualizarOrganizadores(temporadaId, [])
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/1 competición en esta temporada/)
    expect(Object.keys(await organizadoresDe(temporadaId))).toEqual([MANUAL])
  })

  it('una temporada cerrada no admite cambios de organizadores, también en servidor', async () => {
    const temporadaId = await crearTemporadaDePrueba()
    const { error } = await admin.from('temporadas').update({ cerrada: true, cerrada_en: new Date().toISOString() }).eq('id', temporadaId)
    if (error) throw error

    const resultado = await actualizarOrganizadores(temporadaId, [{ proveedorId: MANUAL, configuracion: {} }])
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/cerrada/i)
    expect(await organizadoresDe(temporadaId)).toEqual({})
  })

  it('un entrenador (no admin) no puede cambiarlos', async () => {
    const temporadaId = await crearTemporadaDePrueba()
    const { nombre, inicio, fin } = await datosDe(temporadaId)

    const resultado = await accionComo('entrenadorPrincipal', () =>
      actualizarTemporada(temporadaId, nombre, inicio, fin, [{ proveedorId: MANUAL, configuracion: {} }])
    )
    expect(resultado.ok).toBe(false)
    expect(await organizadoresDe(temporadaId)).toEqual({})
  })

  it('el alta propone los organizadores de la temporada más reciente y guarda los elegidos con la temporada nueva', async () => {
    const reciente = await crearTemporadaDePrueba('2099-09-01', '2100-06-30')
    await actualizarOrganizadores(reciente, [
      { proveedorId: FMVB, configuracion: { clubId: '21' } },
      { proveedorId: MANUAL, configuracion: {} },
    ])

    const propuesta = await accionComo('admin', () => obtenerOrganizadoresParaNuevaTemporada())
    expect(propuesta.ok).toBe(true)
    if (!propuesta.ok) return
    expect(propuesta.catalogo.map((o) => o.code)).toEqual(expect.arrayContaining(['fmvb', 'rfevb', 'manual']))
    expect(propuesta.catalogo.find((o) => o.code === 'fmvb')).toMatchObject({
      nombre: 'FMVB',
      descripcion: 'Federación Madrileña de Voleibol',
      escudoUrl: '/organizadores/fmvb.png',
    })
    expect(propuesta.catalogo.find((o) => o.code === 'manual')?.escudoUrl).toBeNull()
    expect(propuesta.catalogo.find((o) => o.code === 'rfevb')?.campos.map((c) => c.clave)).toEqual(['clubId', 'gruposIds'])
    expect(propuesta.catalogo.find((o) => o.code === 'manual')?.campos).toEqual([])
    expect(propuesta.propuesta).toEqual(
      expect.arrayContaining([
        { proveedorId: FMVB, configuracion: { clubId: '21' } },
        { proveedorId: MANUAL, configuracion: {} },
      ])
    )
    expect(propuesta.propuesta).toHaveLength(2)

    const nombre = `Temporada de prueba ${randomUUID()}`
    const creada = await accionComo('admin', () =>
      crearTemporada(nombre, '2100-09-01', '2101-06-30', [{ proveedorId: FMVB, configuracion: { clubId: '22' } }])
    )
    expect(creada).toEqual({ ok: true })
    const { data: fila } = await admin.from('temporadas').select('id').eq('nombre', nombre).single()
    const nuevaId = limpieza.temporada(fila!.id as string)
    expect(await organizadoresDe(nuevaId)).toEqual({ [FMVB]: { clubId: '22' } })
  })

  it('un alta con un organizador mal configurado no crea la temporada', async () => {
    const nombre = `Temporada de prueba ${randomUUID()}`
    const creada = await accionComo('admin', () =>
      crearTemporada(nombre, '2030-09-01', '2031-06-30', [{ proveedorId: FMVB, configuracion: {} }])
    )
    expect(creada.ok).toBe(false)
    const { data } = await admin.from('temporadas').select('id').eq('nombre', nombre)
    for (const fila of data ?? []) limpieza.temporada(fila.id as string)
    expect(data).toHaveLength(0)
  })
})

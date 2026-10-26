import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import sharp from 'sharp'
import { actualizarEdicionLiga, guardarEdicionLiga, guardarLiga } from '@/app/admin/ligas/actions'
import { obtenerLigas } from '@/lib/ligas/ligasDeClub'
import { obtenerCatalogoOrganizadores } from '@/lib/temporadas/organizadoresDeTemporada'
import { REGLAS_LIGA_POR_DEFECTO } from '@/lib/ligas/reglasLiga'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #828 (Torneos y Ligas): las Server Actions contra la BD local
// real. Storage se simula (como en patrocinadoresActions): lo que se cubre es
// subir → guardar → borrar lo sustituido. Cada liga y temporada creadas se
// registran para borrarlas (las ediciones caen en cascada).

const URL_BUCKET = 'http://127.0.0.1:54321/storage/v1/object/public/club/'
const storageUpload = vi.fn()
const storageRemove = vi.fn()
vi.mock('@/lib/supabaseAdmin', () => ({
  crearClienteSupabaseAdmin: () => ({
    storage: {
      from: () => ({
        upload: storageUpload,
        remove: storageRemove,
        getPublicUrl: (ruta: string) => ({ data: { publicUrl: `${URL_BUCKET}${ruta}` } }),
      }),
    },
  }),
}))

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

beforeEach(() => {
  storageUpload.mockReset().mockResolvedValue({ error: null })
  storageRemove.mockReset().mockResolvedValue({ error: null })
})

async function png(): Promise<Blob> {
  const contenido = await sharp({ create: { width: 64, height: 32, channels: 4, background: '#0F5A2A' } }).png().toBuffer()
  return new Blob([new Uint8Array(contenido)], { type: 'image/png' })
}

async function formulario(nombre: string, conLogo = true): Promise<FormData> {
  const fd = new FormData()
  fd.set('nombre', nombre)
  if (conLogo) fd.set('logo', await png(), 'logo.png')
  return fd
}

async function ligaDeBD(id: string) {
  return conTransaccionPropietario(async (client) => (await obtenerLigas(client)).find((l) => l.id === id))
}

/** Crea una liga como admin y la registra para borrarla. */
async function crearLiga(nombre = `Liga de prueba ${randomUUID()}`): Promise<string> {
  const resultado = await accionComo('admin', async () => guardarLiga(null, await formulario(nombre)))
  if (!resultado.ok) throw new Error(resultado.error)
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<{ id: string }>('select id from proveedores_competicion where nombre = $1', [nombre])
  )
  return limpieza.liga(rows[0].id)
}

async function crearTemporada(cerrada = false): Promise<string> {
  const { data, error } = await admin
    .from('temporadas')
    .insert({ nombre: `Temporada de prueba ${randomUUID()}`, fecha_inicio: '2031-09-01', fecha_fin: '2032-06-30', activa: false, cerrada })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la temporada de prueba: ${error?.message}`)
  return limpieza.temporada(data.id as string)
}

describe('guardarLiga', () => {
  it('el admin crea una liga como proveedor de competición, con su logotipo', async () => {
    const nombre = `Liga de adultos ${randomUUID()}`
    const id = await crearLiga(nombre)

    const { rows } = await conTransaccionPropietario((client) =>
      client.query('select code, tipo, adaptador, activo, logo_url from proveedores_competicion where id = $1', [id])
    )
    expect(rows[0]).toMatchObject({ tipo: 'liga', adaptador: 'liga', activo: true })
    expect(rows[0].code).toMatch(/^liga-[0-9a-f]{8}$/)
    expect(storageUpload).toHaveBeenCalledTimes(1)
    expect(storageUpload.mock.calls[0][0]).toMatch(/^liga-[0-9a-f-]+\.png$/)
    expect(rows[0].logo_url).toBe(`${URL_BUCKET}${storageUpload.mock.calls[0][0]}`)
    expect((await ligaDeBD(id))?.nombre).toBe(nombre)
  })

  it('aparece en el catálogo de organizadores de la temporada, con su logotipo', async () => {
    const id = await crearLiga()
    const catalogo = await conTransaccionPropietario((client) => obtenerCatalogoOrganizadores(client))
    const organizador = catalogo.find((o) => o.proveedorId === id)

    expect(organizador).toBeDefined()
    expect(organizador?.escudoUrl).toMatch(new RegExp(`^${URL_BUCKET}liga-`))
    expect(organizador?.campos.map((c) => c.clave)).toEqual(['ligaClubId'])
    // Las federaciones conservan su logo estático.
    expect(catalogo.find((o) => o.code === 'fmvb')?.escudoUrl).toBeTruthy()
  })

  it('sin logotipo o sin nombre no crea nada', async () => {
    const sinLogo = await accionComo('admin', async () => guardarLiga(null, await formulario('Sin logo', false)))
    expect(sinLogo).toMatchObject({ ok: false, errores: { logo: 'El logotipo es obligatorio.' } })

    const sinNombre = await accionComo('admin', async () => guardarLiga(null, await formulario('  ')))
    expect(sinNombre).toMatchObject({ ok: false, errores: { nombre: expect.any(String) } })

    expect(storageUpload).not.toHaveBeenCalled()
  })

  it('rechaza un nombre ya usado por otro organizador y borra el logotipo recién subido', async () => {
    const nombre = `Liga repetida ${randomUUID()}`
    await crearLiga(nombre)
    storageUpload.mockClear()

    const resultado = await accionComo('admin', async () => guardarLiga(null, await formulario(nombre.toUpperCase())))

    expect(resultado).toEqual({ ok: false, error: 'Ya existe un organizador con ese nombre.' })
    expect(storageRemove).toHaveBeenCalledTimes(1)
    expect(storageRemove.mock.calls[0][0][0]).toBe(storageUpload.mock.calls[0][0])
  })

  it('editar cambia el nombre; con logotipo nuevo borra el anterior, sin él lo conserva', async () => {
    const id = await crearLiga()
    const antes = (await ligaDeBD(id))!

    const soloNombre = await accionComo('admin', async () => guardarLiga(id, await formulario(`${antes.nombre} bis`, false)))
    expect(soloNombre).toEqual({ ok: true })
    const trasNombre = (await ligaDeBD(id))!
    expect(trasNombre).toMatchObject({ nombre: `${antes.nombre} bis`, logoUrl: antes.logoUrl })
    expect(storageRemove).not.toHaveBeenCalled()

    const conLogo = await accionComo('admin', async () => guardarLiga(id, await formulario(trasNombre.nombre)))
    expect(conLogo).toEqual({ ok: true })
    const trasLogo = (await ligaDeBD(id))!
    expect(trasLogo.logoUrl).not.toBe(antes.logoUrl)
    expect(storageRemove).toHaveBeenCalledTimes(1)
    expect(storageRemove.mock.calls[0][0]).toHaveLength(1)
  })

  it('guarda, cambia y quita los colores de la liga; sin ellos, null', async () => {
    const id = await crearLiga()
    expect((await ligaDeBD(id))!.colores).toEqual({ primario: null, secundario: null })

    const fd = await formulario('Liga con colores', false)
    fd.set('colorPrimario', '#0f1f3d')
    fd.set('colorSecundario', 'F26A00')
    expect(await accionComo('admin', async () => guardarLiga(id, fd))).toEqual({ ok: true })
    expect((await ligaDeBD(id))!.colores).toEqual({ primario: '#0F1F3D', secundario: '#F26A00' })

    const sinColores = await formulario('Liga con colores', false)
    sinColores.set('colorPrimario', '')
    sinColores.set('colorSecundario', '')
    expect(await accionComo('admin', async () => guardarLiga(id, sinColores))).toEqual({ ok: true })
    expect((await ligaDeBD(id))!.colores).toEqual({ primario: null, secundario: null })
  })

  it('rechaza un color que no es hexadecimal o sin contraste con el texto', async () => {
    const id = await crearLiga()
    const malo = await formulario('Liga mala', false)
    malo.set('colorPrimario', 'azul')
    const formato = await accionComo('admin', async () => guardarLiga(id, malo))
    expect(formato).toMatchObject({ ok: false, errores: { colorPrimario: expect.any(String) } })

    const claro = await formulario('Liga mala', false)
    claro.set('colorPrimario', '#FFFF99')
    const contraste = await accionComo('admin', async () => guardarLiga(id, claro))
    expect(contraste).toMatchObject({ ok: false, errores: { colorPrimario: expect.any(String) } })
    expect((await ligaDeBD(id))!.colores.primario).toBeNull()
  })

  it('no edita un proveedor que no es una liga', async () => {
    const { rows } = await conTransaccionPropietario((client) => client.query<{ id: string }>(`select id from proveedores_competicion where code = 'fmvb'`))
    const resultado = await accionComo('admin', async () => guardarLiga(rows[0].id, await formulario('Intento')))
    expect(resultado).toMatchObject({ ok: false, error: expect.stringContaining('ya no existe') })
  })

  it('el director técnico puede; el entrenador no', async () => {
    const dt = await accionComo('directorTecnico', async () => guardarLiga(null, await formulario(`Liga del DT ${randomUUID()}`)))
    expect(dt).toEqual({ ok: true })
    await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ id: string }>(`select id from proveedores_competicion where tipo = 'liga' and nombre like 'Liga del DT %'`)
      rows.forEach((fila) => limpieza.liga(fila.id))
    })

    const entrenador = await accionComo('entrenadorPrincipal', async () => guardarLiga(null, await formulario('Liga del entrenador')))
    expect(entrenador).toMatchObject({ ok: false, error: expect.stringContaining('No tienes permiso') })
    const { rows } = await conTransaccionPropietario((client) =>
      client.query(`select 1 from proveedores_competicion where nombre = 'Liga del entrenador'`)
    )
    expect(rows).toHaveLength(0)
  })
})

describe('ediciones de una liga', () => {
  it('crea la edición con las reglas por temporada y rechaza una segunda en la misma', async () => {
    const ligaId = await crearLiga()
    const temporadaId = await crearTemporada()

    const alta = await accionComo('admin', () =>
      guardarEdicionLiga(ligaId, temporadaId, { ...REGLAS_LIGA_POR_DEFECTO, duracionPartidoMin: '75', tiemposMuertosSet: '3' })
    )
    expect(alta).toEqual({ ok: true })
    const liga = (await ligaDeBD(ligaId))!
    expect(liga.ediciones).toHaveLength(1)
    expect(liga.ediciones[0].reglas).toEqual({ ...REGLAS_LIGA_POR_DEFECTO, duracionPartidoMin: 75, tiemposMuertosSet: 3 })

    const repetida = await accionComo('admin', () => guardarEdicionLiga(ligaId, temporadaId, REGLAS_LIGA_POR_DEFECTO))
    expect(repetida).toEqual({ ok: false, error: 'La liga ya tiene una edición en esa temporada.' })
  })

  it('valida las reglas y no guarda nada si alguna falla', async () => {
    const ligaId = await crearLiga()
    const temporadaId = await crearTemporada()

    const resultado = await accionComo('admin', () =>
      guardarEdicionLiga(ligaId, temporadaId, { ...REGLAS_LIGA_POR_DEFECTO, setsPartido: 4, puntosSet: 0 })
    )
    expect(resultado).toMatchObject({ ok: false, errores: { setsPartido: expect.any(String), puntosSet: expect.any(String) } })
    expect((await ligaDeBD(ligaId))!.ediciones).toHaveLength(0)
  })

  it('edita las reglas de una edición existente', async () => {
    const ligaId = await crearLiga()
    const temporadaId = await crearTemporada()
    await accionComo('admin', () => guardarEdicionLiga(ligaId, temporadaId, REGLAS_LIGA_POR_DEFECTO))
    const edicion = (await ligaDeBD(ligaId))!.ediciones[0]

    const resultado = await accionComo('admin', () =>
      actualizarEdicionLiga(edicion.id, { ...REGLAS_LIGA_POR_DEFECTO, setsPartido: 5, puntosSet: 21 })
    )
    expect(resultado).toEqual({ ok: true })
    expect((await ligaDeBD(ligaId))!.ediciones[0].reglas).toMatchObject({ setsPartido: 5, puntosSet: 21 })
  })

  it('en una temporada cerrada no se crea ni se edita', async () => {
    const ligaId = await crearLiga()
    const abierta = await crearTemporada()
    await accionComo('admin', () => guardarEdicionLiga(ligaId, abierta, REGLAS_LIGA_POR_DEFECTO))
    const edicion = (await ligaDeBD(ligaId))!.ediciones[0]
    await conTransaccionPropietario((client) => client.query('update temporadas set cerrada = true where id = $1', [abierta]))
    const otraCerrada = await crearTemporada(true)

    const alta = await accionComo('admin', () => guardarEdicionLiga(ligaId, otraCerrada, REGLAS_LIGA_POR_DEFECTO))
    expect(alta).toMatchObject({ ok: false, error: expect.stringContaining('está cerrada') })

    const cambio = await accionComo('admin', () => actualizarEdicionLiga(edicion.id, { ...REGLAS_LIGA_POR_DEFECTO, puntosSet: 21 }))
    expect(cambio).toMatchObject({ ok: false, error: expect.stringContaining('está cerrada') })
    expect((await ligaDeBD(ligaId))!.ediciones[0].reglas.puntosSet).toBe(25)
  })

  it('el entrenador no puede crear ni editar ediciones', async () => {
    const ligaId = await crearLiga()
    const temporadaId = await crearTemporada()

    const resultado = await accionComo('entrenadorPrincipal', () => guardarEdicionLiga(ligaId, temporadaId, REGLAS_LIGA_POR_DEFECTO))
    expect(resultado).toMatchObject({ ok: false, error: expect.stringContaining('No tienes permiso') })
    expect((await ligaDeBD(ligaId))!.ediciones).toHaveLength(0)
  })

  it('el proveedor liga tiene adaptador y pide el id del club en la liga', async () => {
    const { construirAdaptador, camposConfiguracionDelAdaptador } = await import('@/lib/competiciones/proveedores/construirAdaptador')
    expect(() => construirAdaptador('liga')).not.toThrow()
    expect(camposConfiguracionDelAdaptador('liga')).toEqual([expect.objectContaining({ clave: 'ligaClubId', tipo: 'entero', obligatorio: true })])
  })
})

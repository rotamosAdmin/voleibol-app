import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import sharp from 'sharp'
import { actualizarPabellon, borrarPabellon, cambiarImagenPabellon, crearPabellon } from '@/app/admin/pabellones/actions'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #843: tipo de instalación, descripción e imagen de un pabellón
// contra la BD local real. Storage se simula (como en identidadClubActions):
// lo que se cubre es el orden subir → guardar → borrar lo sustituido.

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

async function crearConNombre(nombre: string, ...resto: Parameters<typeof crearPabellon> extends [string, string, unknown, ...infer R] ? R : never) {
  const resultado = await accionComo('admin', () => crearPabellon(nombre, 'Calle Falsa 123', [], ...resto))
  if (resultado.ok) limpieza.pabellon(resultado.id)
  return resultado
}

async function fila(id: string) {
  const { data } = await admin.from('pabellones').select('tipo, descripcion, imagen_url').eq('id', id).single()
  return data
}

async function imagenFormData(): Promise<FormData> {
  const contenido = await sharp({ create: { width: 64, height: 32, channels: 3, background: '#0F5A2A' } }).jpeg().toBuffer()
  const formData = new FormData()
  formData.set('imagen', new File([new Uint8Array(contenido)], 'foto.jpg', { type: 'image/jpeg' }))
  return formData
}

describe('crearPabellon / actualizarPabellon — tipo y descripción', () => {
  it('por defecto crea un "pabellon" sin descripción ni imagen y devuelve el id', async () => {
    const resultado = await crearConNombre(`Pabellón de prueba ${randomUUID()}`)
    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    expect(await fila(resultado.id)).toEqual({ tipo: 'pabellon', descripcion: null, imagen_url: null })
  })

  it('crea un pabellón exterior con descripción (recortada) y se puede editar', async () => {
    const nombre = `Pabellón de prueba ${randomUUID()}`
    const resultado = await crearConNombre(nombre, false, null, null, 'exterior', '  Cancha al aire libre  ')
    if (!resultado.ok) throw new Error(resultado.error)
    expect(await fila(resultado.id)).toMatchObject({ tipo: 'exterior', descripcion: 'Cancha al aire libre' })

    const editado = await accionComo('admin', () =>
      actualizarPabellon(resultado.id, nombre, 'Calle Nueva 1', false, null, null, 'pabellon', '')
    )
    expect(editado).toEqual({ ok: true })
    expect(await fila(resultado.id)).toMatchObject({ tipo: 'pabellon', descripcion: null })
  })

  it('rechaza un tipo desconocido y una descripción de más de 500 caracteres, sin tocar la base', async () => {
    const nombre = `Pabellón de prueba ${randomUUID()}`
    const tipoMalo = await accionComo('admin', () =>
      crearPabellon(nombre, '', [], false, null, null, 'estadio' as unknown as 'pabellon')
    )
    expect(tipoMalo).toEqual({ ok: false, error: 'El tipo de instalación no es válido.' })

    const larga = await accionComo('admin', () => crearPabellon(nombre, '', [], false, null, null, 'pabellon', 'x'.repeat(501)))
    expect(larga).toEqual({ ok: false, error: 'La descripción no puede superar los 500 caracteres.' })

    const { data } = await admin.from('pabellones').select('id').eq('nombre', nombre)
    expect(data).toEqual([])
  })

  it('un entrenador (no admin) no puede crear con tipo ni descripción', async () => {
    const resultado = await accionComo('entrenadorPrincipal', () =>
      crearPabellon(`Pabellón de prueba ${randomUUID()}`, '', [], false, null, null, 'exterior', 'x')
    )
    expect(resultado.ok).toBe(false)
  })
})

describe('cambiarImagenPabellon', () => {
  it('sube la imagen, guarda su URL y al cambiarla borra la anterior', async () => {
    const creado = await crearConNombre(`Pabellón de prueba ${randomUUID()}`)
    if (!creado.ok) throw new Error(creado.error)

    expect(await accionComo('admin', async () => cambiarImagenPabellon(creado.id, await imagenFormData()))).toEqual({ ok: true })
    const primera = (await fila(creado.id))!.imagen_url as string
    expect(primera).toMatch(new RegExp(`^${URL_BUCKET}pabellon-[0-9a-f-]+\\.jpg$`))
    expect(storageUpload).toHaveBeenCalledTimes(1)
    expect(storageRemove).not.toHaveBeenCalled()

    expect(await accionComo('admin', async () => cambiarImagenPabellon(creado.id, await imagenFormData()))).toEqual({ ok: true })
    const segunda = (await fila(creado.id))!.imagen_url as string
    expect(segunda).not.toBe(primera)
    expect(storageRemove).toHaveBeenCalledWith([primera.replace(URL_BUCKET, '')])
  })

  it('un archivo que no es una imagen se rechaza y no se guarda nada', async () => {
    const creado = await crearConNombre(`Pabellón de prueba ${randomUUID()}`)
    if (!creado.ok) throw new Error(creado.error)
    const formData = new FormData()
    formData.set('imagen', new File([new Uint8Array([1, 2, 3])], 'falso.jpg', { type: 'image/jpeg' }))

    const resultado = await accionComo('admin', () => cambiarImagenPabellon(creado.id, formData))
    expect(resultado.ok).toBe(false)
    expect((await fila(creado.id))!.imagen_url).toBeNull()
    expect(storageUpload).not.toHaveBeenCalled()
  })

  it('sin permiso (entrenador) no cambia la imagen y borra la que acababa de subir', async () => {
    const creado = await crearConNombre(`Pabellón de prueba ${randomUUID()}`)
    if (!creado.ok) throw new Error(creado.error)

    const resultado = await accionComo('entrenadorPrincipal', async () => cambiarImagenPabellon(creado.id, await imagenFormData()))
    expect(resultado.ok).toBe(false)
    expect((await fila(creado.id))!.imagen_url).toBeNull()
    expect(storageRemove).toHaveBeenCalledTimes(1)
  })

  it('borrar el pabellón borra también su imagen del almacén', async () => {
    const nombre = `Pabellón de prueba ${randomUUID()}`
    const creado = await crearConNombre(nombre)
    if (!creado.ok) throw new Error(creado.error)
    await accionComo('admin', async () => cambiarImagenPabellon(creado.id, await imagenFormData()))
    const url = (await fila(creado.id))!.imagen_url as string
    storageRemove.mockClear()

    expect(await accionComo('admin', () => borrarPabellon(creado.id, nombre))).toEqual({ ok: true })
    expect(storageRemove).toHaveBeenCalledWith([url.replace(URL_BUCKET, '')])
    expect(await fila(creado.id)).toBeNull()
  })
})

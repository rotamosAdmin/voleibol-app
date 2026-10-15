import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest'
import sharp from 'sharp'
import {
  cambiarActivoPatrocinador,
  cambiarOrdenAleatorioPatrocinadores,
  eliminarPatrocinador,
  guardarPatrocinador,
  moverPatrocinador,
} from '@/app/admin/ajustes/patrocinadores/actions'
import { obtenerAjustesPatrocinadores, obtenerPatrocinadores, obtenerPatrocinadoresAMostrar } from '@/lib/obtenerPatrocinadores'
import type { Patrocinador } from '@/lib/patrocinadores'
import { accionComo } from '../setup/peticionComo'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #812 (Ajustes › Patrocinadores): las Server Actions contra la BD
// local real. Storage se simula (como en identidadClubActions.test.ts): lo
// que se cubre es subir → guardar → borrar lo sustituido. Cada patrocinador
// creado se registra para borrarlo; el orden de los que ya hubiera (no de
// prueba) se guarda antes y se restaura al terminar (docs/TESTING.md), igual
// que «Orden aleatorio» del club (feature #819).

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
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const limpieza = registroDeLimpieza()
let ordenOriginal: { id: string; orden: number }[]
let ordenAleatorioOriginal: boolean

beforeAll(async () => {
  ordenOriginal = await conTransaccionPropietario(async (client) => (await client.query('select id, orden from patrocinadores')).rows)
  ordenAleatorioOriginal = (await obtenerAjustesPatrocinadores()).ordenAleatorio
})

afterAll(async () => {
  await limpieza.limpiar()
  await conTransaccionPropietario(async (client) => {
    for (const { id, orden } of ordenOriginal) {
      await client.query('update patrocinadores set orden = $2 where id = $1', [id, orden])
    }
    await client.query('update clubes set patrocinadores_orden_aleatorio = $1', [ordenAleatorioOriginal])
  })
})

beforeEach(() => {
  storageUpload.mockReset().mockResolvedValue({ error: null })
  storageRemove.mockReset().mockResolvedValue({ error: null })
})

const DATOS = {
  nombre: 'Patrocinador de prueba',
  descripcion: 'Material deportivo',
  web: 'www.prueba-patrocinio.es',
  direccion: '',
  personaContacto: 'Ana',
  email: 'Hola@Prueba-Patrocinio.es',
  telefono: '',
  destinoLogo: 'web',
  accionContacto: 'email',
}

async function png(): Promise<Blob> {
  const contenido = await sharp({ create: { width: 64, height: 32, channels: 4, background: '#0F5A2A' } }).png().toBuffer()
  return new Blob([new Uint8Array(contenido)], { type: 'image/png' })
}

async function formulario(datos: object, conLogo = true): Promise<FormData> {
  const fd = new FormData()
  fd.set('datos', JSON.stringify(datos))
  if (conLogo) fd.set('logo', await png(), 'logo.png')
  return fd
}

/** Crea un patrocinador como admin, lo registra para borrarlo y lo devuelve. */
async function crear(nombre: string): Promise<Patrocinador> {
  const resultado = await accionComo('admin', async () => guardarPatrocinador(null, await formulario({ ...DATOS, nombre })))
  if (!resultado.ok) throw new Error(resultado.error)
  const creado = resultado.patrocinadores.find((p) => p.nombre === nombre)!
  limpieza.patrocinador(creado.id)
  return creado
}

describe('guardarPatrocinador', () => {
  it('el admin crea un patrocinador normalizado, al final del orden, con el logo subido', async () => {
    const antes = await obtenerPatrocinadores({ soloActivos: false })

    const creado = await crear('Alta de prueba')

    expect(creado).toMatchObject({
      nombre: 'Alta de prueba',
      web: 'https://www.prueba-patrocinio.es',
      email: 'hola@prueba-patrocinio.es',
      direccion: null,
      personaContacto: 'Ana',
      accionContacto: 'email',
      activo: true,
    })
    expect(storageUpload).toHaveBeenCalledTimes(1)
    expect(storageUpload.mock.calls[0][0]).toMatch(/^patrocinador-[0-9a-f-]+\.png$/)
    expect(creado.logoUrl).toBe(`${URL_BUCKET}${storageUpload.mock.calls[0][0]}`)
    expect(creado.orden).toBeGreaterThan(Math.max(0, ...antes.map((p) => p.orden)))
  })

  it('sin logotipo no crea nada', async () => {
    const resultado = await accionComo('admin', async () => guardarPatrocinador(null, await formulario(DATOS, false)))

    expect(resultado).toMatchObject({ ok: false, errores: { logo: 'El logotipo es obligatorio.' } })
    expect(storageUpload).not.toHaveBeenCalled()
  })

  it('con campos no válidos no sube el logo ni escribe', async () => {
    const resultado = await accionComo('admin', async () =>
      guardarPatrocinador(null, await formulario({ ...DATOS, nombre: '', email: 'mal' }))
    )

    expect(resultado).toMatchObject({ ok: false, errores: { nombre: expect.any(String), email: 'Email no válido.' } })
    expect(storageUpload).not.toHaveBeenCalled()
  })

  it('editar sin logo nuevo conserva el anterior; con logo nuevo borra el anterior', async () => {
    const creado = await crear('Edición de prueba')
    storageUpload.mockClear()

    const sinLogo = await accionComo('admin', async () =>
      guardarPatrocinador(creado.id, await formulario({ ...DATOS, nombre: 'Edición de prueba', descripcion: 'Otra' }, false))
    )
    expect(sinLogo.ok && sinLogo.patrocinadores.find((p) => p.id === creado.id)).toMatchObject({
      descripcion: 'Otra',
      logoUrl: creado.logoUrl,
    })
    expect(storageRemove).not.toHaveBeenCalled()

    const conLogo = await accionComo('admin', async () =>
      guardarPatrocinador(creado.id, await formulario({ ...DATOS, nombre: 'Edición de prueba' }))
    )
    const editado = conLogo.ok ? conLogo.patrocinadores.find((p) => p.id === creado.id)! : null
    expect(editado?.logoUrl).not.toBe(creado.logoUrl)
    expect(storageRemove).toHaveBeenCalledWith([creado.logoUrl.slice(URL_BUCKET.length)])
  })

  it('si falla la subida del logo no escribe nada', async () => {
    storageUpload.mockResolvedValue({ error: { message: 'caído' } })
    const antes = await obtenerPatrocinadores({ soloActivos: false })

    const resultado = await accionComo('admin', async () => guardarPatrocinador(null, await formulario(DATOS)))

    expect(resultado).toMatchObject({ ok: false, error: 'No se ha podido subir el logotipo. Inténtalo de nuevo.' })
    expect(await obtenerPatrocinadores({ soloActivos: false })).toHaveLength(antes.length)
  })

  it('la base de datos exige el dato de la acción de contacto (CHECK)', async () => {
    const creado = await crear('Check de prueba')
    await expect(
      conTransaccionPropietario((client) =>
        client.query(`update patrocinadores set email = null, accion_contacto = 'email' where id = $1`, [creado.id])
      )
    ).rejects.toThrow(/patrocinadores_accion_con_dato/)
  })
})

describe('activar, ordenar y eliminar', () => {
  it('desactivar lo quita de los activos sin eliminarlo', async () => {
    const creado = await crear('Activo de prueba')

    const resultado = await accionComo('admin', () => cambiarActivoPatrocinador(creado.id, false))

    expect(resultado.ok && resultado.patrocinadores.find((p) => p.id === creado.id)?.activo).toBe(false)
    expect((await obtenerPatrocinadores({ soloActivos: true })).map((p) => p.id)).not.toContain(creado.id)
    expect((await obtenerPatrocinadores({ soloActivos: false })).map((p) => p.id)).toContain(creado.id)
  })

  it('subir y bajar intercambian la posición con el vecino; en el extremo no cambia nada', async () => {
    const primero = await crear('Orden A de prueba')
    const segundo = await crear('Orden B de prueba')
    const ids = async () => (await obtenerPatrocinadores({ soloActivos: false })).map((p) => p.id)

    await accionComo('admin', () => moverPatrocinador(segundo.id, 'subir'))
    let lista = await ids()
    expect(lista.indexOf(segundo.id)).toBe(lista.indexOf(primero.id) - 1)

    await accionComo('admin', () => moverPatrocinador(segundo.id, 'bajar'))
    lista = await ids()
    expect(lista.indexOf(segundo.id)).toBe(lista.indexOf(primero.id) + 1)

    const ultimo = lista[lista.length - 1]
    const resultado = await accionComo('admin', () => moverPatrocinador(ultimo, 'bajar'))
    expect(resultado.ok).toBe(true)
    expect(await ids()).toEqual(lista)
  })

  it('eliminar borra la fila y su logotipo', async () => {
    const creado = await crear('Baja de prueba')

    const resultado = await accionComo('admin', () => eliminarPatrocinador(creado.id))

    expect(resultado.ok && resultado.patrocinadores.map((p) => p.id)).not.toContain(creado.id)
    expect(storageRemove).toHaveBeenCalledWith([creado.logoUrl.slice(URL_BUCKET.length)])
    expect(await accionComo('admin', () => eliminarPatrocinador(creado.id))).toEqual({
      ok: false,
      error: 'El patrocinador ya no existe. Recarga la página.',
    })
  })
})

describe('orden aleatorio (feature #819)', () => {
  it('desactivado, se muestran en su orden; activado, los mismos activos barajados', async () => {
    await crear('Aleatorio A de prueba')
    await crear('Aleatorio B de prueba')
    await crear('Aleatorio C de prueba')
    const enOrden = (await obtenerPatrocinadores({ soloActivos: true })).map((p) => p.id)

    expect(await accionComo('admin', () => cambiarOrdenAleatorioPatrocinadores(false))).toEqual({ ok: true, ordenAleatorio: false })
    expect((await obtenerAjustesPatrocinadores()).ordenAleatorio).toBe(false)
    expect((await obtenerPatrocinadoresAMostrar()).map((p) => p.id)).toEqual(enOrden)

    expect(await accionComo('admin', () => cambiarOrdenAleatorioPatrocinadores(true))).toEqual({ ok: true, ordenAleatorio: true })
    expect((await obtenerAjustesPatrocinadores()).ordenAleatorio).toBe(true)
    const ordenes = new Set<string>()
    for (let i = 0; i < 20; i++) {
      const ids = (await obtenerPatrocinadoresAMostrar()).map((p) => p.id)
      expect([...ids].sort()).toEqual([...enOrden].sort())
      ordenes.add(ids.join())
    }
    // Con al menos 3 activos, 20 cargas en el mismo orden es prácticamente imposible.
    expect(ordenes.size).toBeGreaterThan(1)
    // La lista de Ajustes no se baraja.
    expect((await obtenerPatrocinadores({ soloActivos: true })).map((p) => p.id)).toEqual(enOrden)
  })
})

describe('permisos', () => {
  it.each(['secretaria', 'directorTecnico', 'entrenadorPrincipal'] as const)('%s no puede gestionar patrocinadores', async (usuario) => {
    const creado = await crear(`Permisos ${usuario} de prueba`)
    const sinPermiso = { ok: false, error: 'No tienes permiso para gestionar los patrocinadores.' }

    expect(await accionComo(usuario, async () => guardarPatrocinador(null, await formulario(DATOS)))).toEqual(sinPermiso)
    expect(await accionComo(usuario, () => cambiarActivoPatrocinador(creado.id, false))).toEqual(sinPermiso)
    expect(await accionComo(usuario, () => moverPatrocinador(creado.id, 'subir'))).toEqual(sinPermiso)
    expect(await accionComo(usuario, () => eliminarPatrocinador(creado.id))).toEqual(sinPermiso)
    expect(await accionComo(usuario, () => cambiarOrdenAleatorioPatrocinadores(true))).toEqual(sinPermiso)
    expect((await obtenerPatrocinadores({ soloActivos: true })).map((p) => p.id)).toContain(creado.id)
  })
})

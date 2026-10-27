import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest'
import sharp from 'sharp'
import { guardarIdentidadClub } from '@/app/admin/ajustes/identidad/actions'
import { GET as iconoClub } from '@/app/api/club/icono/route'
import { obtenerClubActual, obtenerIdentidadClub } from '@/lib/club'
import { accionComo } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Feature #672 (Ajustes › Identidad): guardarIdentidadClub() contra la BD
// local real. Storage se simula (como en incidenciasActions.test.ts): lo que
// se cubre es el orden subir → guardar → borrar lo sustituido, no Storage.
// La acción modifica la fila única de `clubes`, que no es de prueba: se
// guarda entera antes y se restaura al terminar (docs/TESTING.md).

const URL_BUCKET = 'http://127.0.0.1:54321/storage/v1/object/public/club/'
const storageUpload = vi.fn()
const storageRemove = vi.fn()
const storageDownload = vi.fn()
vi.mock('@/lib/supabaseAdmin', () => ({
  crearClienteSupabaseAdmin: () => ({
    storage: {
      from: () => ({
        upload: storageUpload,
        remove: storageRemove,
        download: storageDownload,
        getPublicUrl: (ruta: string) => ({ data: { publicUrl: `${URL_BUCKET}${ruta}` } }),
      }),
    },
  }),
}))

let filaOriginal: Record<string, unknown>

beforeAll(async () => {
  filaOriginal = await conTransaccionPropietario(async (client) => (await client.query('select * from clubes limit 1')).rows[0])
})

afterAll(async () => {
  const columnas = { ...filaOriginal }
  const id = columnas.id
  delete columnas.id
  delete columnas.created_at
  const nombres = Object.keys(columnas)
  await conTransaccionPropietario((client) =>
    client.query(
      `update clubes set ${nombres.map((nombre, i) => `"${nombre}" = $${i + 2}`).join(', ')} where id = $1`,
      [id, ...Object.values(columnas)]
    )
  )
})

beforeEach(() => {
  storageUpload.mockReset().mockResolvedValue({ error: null })
  storageRemove.mockReset().mockResolvedValue({ error: null })
  storageDownload.mockReset()
})

const DATOS = {
  nombre: 'Club Voleibol Prueba Identidad',
  nombreCorto: 'Prueba Identidad',
  nombreApp: 'Voleibol Prueba',
  subtitulo: 'Club de Voleibol',
  ciudad: 'Collado Villalba, Madrid',
  emailContacto: 'Club@Prueba.es',
  telefono: '+34 600 000 000',
  web: 'www.prueba.es',
  descripcion: 'Un club de prueba.',
  cif: 'g12345678',
  numeroRegistro: 'CAM-5678',
  fechaConstitucion: '2005-03-15',
  redInstagram: '@prueba',
  redX: '',
  redFacebook: 'facebook.com/prueba',
  redYoutube: '',
}

async function png(): Promise<Blob> {
  const contenido = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#0F5A2A' } }).png().toBuffer()
  return new Blob([new Uint8Array(contenido)], { type: 'image/png' })
}

function formulario(datos: object, extra: (fd: FormData) => void = () => {}): FormData {
  const fd = new FormData()
  fd.set('datos', JSON.stringify(datos))
  extra(fd)
  return fd
}

describe('guardarIdentidadClub', () => {
  it('el admin guarda los datos normalizados y se reflejan en el club', async () => {
    const resultado = await accionComo('admin', () => guardarIdentidadClub(formulario(DATOS)))

    expect(resultado.ok).toBe(true)
    const identidad = await obtenerIdentidadClub()
    expect(identidad).toMatchObject({
      nombre: 'Club Voleibol Prueba Identidad',
      nombreCorto: 'Prueba Identidad',
      nombreApp: 'Voleibol Prueba',
      emailContacto: 'club@prueba.es',
      web: 'https://www.prueba.es',
      cif: 'G12345678',
      fechaConstitucion: '2005-03-15',
      redInstagram: 'prueba',
      redX: null,
      redFacebook: 'prueba',
    })
    expect(await obtenerClubActual()).toMatchObject({ nombre: DATOS.nombre, nombreCorto: DATOS.nombreCorto })
    // Sin imágenes en el envío, se conservan las que hubiera.
    expect(identidad.escudoUrl).toBe(filaOriginal.escudo_url)
    expect(storageUpload).not.toHaveBeenCalled()
  })

  it('sustituye el escudo: sube el nuevo y borra el anterior del bucket', async () => {
    await conTransaccionPropietario((client) =>
      client.query(`update clubes set escudo_url = $1`, [`${URL_BUCKET}escudo-anterior.png`])
    )

    const imagen = new File([await png()], 'escudo.png', { type: 'image/png' })
    const resultado = await accionComo('admin', () =>
      guardarIdentidadClub(formulario(DATOS, (fd) => fd.set('imagen-escudo', imagen)))
    )

    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    expect(storageUpload).toHaveBeenCalledTimes(1)
    expect(storageUpload.mock.calls[0][0]).toMatch(/^escudo-[0-9a-f-]+\.png$/)
    expect(resultado.identidad.escudoUrl).toBe(`${URL_BUCKET}${storageUpload.mock.calls[0][0]}`)
    expect(storageRemove).toHaveBeenCalledWith(['escudo-anterior.png'])
  })

  it('elimina la imagen del login; una imagen de public/ no se borra del bucket', async () => {
    await conTransaccionPropietario((client) => client.query(`update clubes set login_imagen_url = '/login-hero.png'`))

    const resultado = await accionComo('admin', () =>
      guardarIdentidadClub(formulario(DATOS, (fd) => fd.set('eliminar-login', '1')))
    )

    expect(resultado.ok).toBe(true)
    expect((await obtenerIdentidadClub()).loginImagenUrl).toBeNull()
    expect(storageRemove).not.toHaveBeenCalled()
  })

  it('rechaza un archivo que no es una imagen sin subir ni guardar nada', async () => {
    const antes = await obtenerIdentidadClub()

    const resultado = await accionComo('admin', () =>
      guardarIdentidadClub(
        formulario({ ...DATOS, nombre: 'No debería guardarse' }, (fd) =>
          fd.set('imagen-login', new File(['no soy una imagen'], 'login.jpg', { type: 'image/jpeg' }))
        )
      )
    )

    expect(resultado).toMatchObject({ ok: false })
    expect(storageUpload).not.toHaveBeenCalled()
    expect(await obtenerIdentidadClub()).toEqual(antes)
  })

  it('si falla la subida, no guarda nada ni borra la imagen actual', async () => {
    storageUpload.mockResolvedValue({ error: { message: 'caído' } })
    const antes = await obtenerIdentidadClub()

    const fallida = await accionComo('admin', async () => {
      const imagen = new File([await png()], 'escudo.png', { type: 'image/png' })
      return guardarIdentidadClub(formulario({ ...DATOS, nombre: 'Tampoco esto' }, (fd) => fd.set('imagen-escudo', imagen)))
    })

    expect(fallida).toEqual({ ok: false, error: 'No se ha podido subir la imagen. Inténtalo de nuevo.' })
    expect(await obtenerIdentidadClub()).toEqual(antes)
    expect(storageRemove).not.toHaveBeenCalled()
  })

  it('devuelve los errores por campo sin guardar', async () => {
    const antes = await obtenerIdentidadClub()

    const resultado = await accionComo('admin', () =>
      guardarIdentidadClub(formulario({ ...DATOS, nombreCorto: '', emailContacto: 'mal' }))
    )

    expect(resultado).toEqual({
      ok: false,
      error: 'Revisa los campos marcados.',
      errores: { nombreCorto: 'Este campo es obligatorio.', emailContacto: 'Email no válido.' },
    })
    expect(await obtenerIdentidadClub()).toEqual(antes)
  })

  it('ignora los campos no editables de un payload manipulado', async () => {
    const resultado = await accionComo('admin', () =>
      guardarIdentidadClub(formulario({ ...DATOS, escudoUrl: 'https://malicioso.example/x.png', razonSocial: 'Otra' }))
    )

    expect(resultado.ok).toBe(true)
    const fila = await conTransaccionPropietario(
      async (client) => (await client.query('select escudo_url, razon_social from clubes limit 1')).rows[0]
    )
    expect(fila.escudo_url).not.toBe('https://malicioso.example/x.png')
    expect(fila.razon_social).toBe(filaOriginal.razon_social)
  })

  it.each(['secretaria', 'directorTecnico', 'entrenadorPrincipal'] as const)('%s no puede guardar', async (usuario) => {
    const antes = await obtenerIdentidadClub()

    const resultado = await accionComo(usuario, () => guardarIdentidadClub(formulario({ ...DATOS, nombre: 'Intruso' })))

    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para cambiar la identidad del club.' })
    expect(await obtenerIdentidadClub()).toEqual(antes)
  })

  it('sin sesión no puede guardar', async () => {
    const resultado = await almacenCookiePeticion.run('', () => guardarIdentidadClub(formulario(DATOS)))

    expect(resultado.ok).toBe(false)
  })
})

// Favicon derivado del escudo (app/api/club/icono).
describe('GET /api/club/icono', () => {
  it('genera el icono cuadrado a partir del escudo del bucket', async () => {
    storageDownload.mockResolvedValue({ data: await png(), error: null })
    await conTransaccionPropietario((client) => client.query('update clubes set escudo_url = $1', [`${URL_BUCKET}escudo-icono.png`]))

    const respuesta = await iconoClub(new Request('http://localhost/api/club/icono?tam=180'))

    expect(storageDownload).toHaveBeenCalledWith('escudo-icono.png')
    expect(respuesta.status).toBe(200)
    expect(respuesta.headers.get('Content-Type')).toBe('image/png')
    const meta = await sharp(Buffer.from(await respuesta.arrayBuffer())).metadata()
    expect([meta.width, meta.height]).toEqual([180, 180])
  })

  it('genera también los iconos de 192 y 512 px del manifiesto (feature #1015)', async () => {
    storageDownload.mockResolvedValue({ data: await png(), error: null })
    await conTransaccionPropietario((client) => client.query('update clubes set escudo_url = $1', [`${URL_BUCKET}escudo-manifiesto.png`]))

    for (const lado of [192, 512]) {
      const respuesta = await iconoClub(new Request(`http://localhost/api/club/icono?tam=${lado}`))

      expect(respuesta.status).toBe(200)
      const meta = await sharp(Buffer.from(await respuesta.arrayBuffer())).metadata()
      expect([meta.width, meta.height]).toEqual([lado, lado])
    }
  })

  it('sin escudo responde 404 y no admite otros tamaños', async () => {
    await conTransaccionPropietario((client) => client.query(`update clubes set escudo_url = null`))

    expect((await iconoClub(new Request('http://localhost/api/club/icono?tam=32'))).status).toBe(404)
    expect((await iconoClub(new Request('http://localhost/api/club/icono?tam=4000'))).status).toBe(400)
  })

  it('no lee rutas fuera de public/ ni URLs ajenas al bucket', async () => {
    for (const url of ['/../package.json', 'https://malicioso.example/escudo.png']) {
      await conTransaccionPropietario((client) => client.query(`update clubes set escudo_url = $1`, [url]))
      expect((await iconoClub(new Request('http://localhost/api/club/icono?tam=32'))).status).toBe(404)
    }
  })
})


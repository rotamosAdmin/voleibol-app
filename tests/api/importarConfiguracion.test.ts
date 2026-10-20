import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest'
import sharp from 'sharp'
import { POST } from '@/app/api/club/importar-configuracion/route'
import { construirConfiguracionPortable, type ConfiguracionPortable } from '@/lib/configuracionPortable'
import type { RespuestaImportarConfiguracion } from '@/lib/importarConfiguracion'
import type { DatosIdentidadClub } from '@/lib/identidadClub'
import { PALETA_POR_DEFECTO } from '@/lib/paletaClub'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Issue #725: POST /api/club/importar-configuracion contra la BD local real.
// Storage se simula (como en identidadClubActions.test.ts). La ruta cambia
// la fila única de `clubes`, que no es de prueba: se guarda entera antes y
// se restaura al terminar (docs/TESTING.md). No crea filas en ninguna tabla.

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

const ESCUDO_ACTUAL = `${URL_BUCKET}escudo-actual.png`
const LOGIN_ACTUAL = `${URL_BUCKET}login-actual.jpg`

beforeEach(async () => {
  storageUpload.mockReset().mockResolvedValue({ error: null })
  storageRemove.mockReset().mockResolvedValue({ error: null })
  await fijarClub({
    nombre: 'Club Voleibol Antes Importar',
    nombre_corto: 'Antes Importar',
    subtitulo: null,
    ciudad: null,
    email_contacto: null,
    telefono: '600000000',
    web: null,
    descripcion: null,
    cif: null,
    numero_registro: null,
    fecha_constitucion: null,
    red_instagram: null,
    red_x: null,
    red_facebook: null,
    red_youtube: null,
    paleta: null,
    duracion_entrenamiento_minutos: 90,
    zona_horaria: 'Europe/Madrid',
    escudo_url: ESCUDO_ACTUAL,
    login_imagen_url: LOGIN_ACTUAL,
  })
})

async function fijarClub(valores: Record<string, unknown>) {
  const nombres = Object.keys(valores)
  await conTransaccionPropietario((client) =>
    client.query(`update clubes set ${nombres.map((nombre, i) => `"${nombre}" = $${i + 1}`).join(', ')}`, Object.values(valores))
  )
}

async function leerClub() {
  return conTransaccionPropietario(async (client) => (await client.query('select * from clubes limit 1')).rows[0])
}

const IDENTIDAD: DatosIdentidadClub = {
  nombre: 'Club Voleibol Importado',
  nombreCorto: 'Importado',
  subtitulo: 'Club de Voleibol',
  ciudad: 'Galapagar, Madrid',
  emailContacto: 'club@importado.es',
  telefono: null,
  web: 'https://www.importado.es',
  descripcion: null,
  cif: 'G87654321',
  numeroRegistro: null,
  fechaConstitucion: '2010-01-01',
  redInstagram: 'importado',
  redX: null,
  redFacebook: null,
  redYoutube: null,
}

const PALETA = { ...PALETA_POR_DEFECTO, primario: '#0B4A22' }

async function dataUriPng(): Promise<string> {
  const contenido = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#0F5A2A' } }).png().toBuffer()
  return `data:image/png;base64,${contenido.toString('base64')}`
}

function fichero(imagenes: ConfiguracionPortable['imagenes'] = { escudo: null, login: null }): ConfiguracionPortable {
  return construirConfiguracionPortable(
    { identidad: IDENTIDAD, paleta: PALETA, duracionEntrenamientoMinutos: 75, zonaHoraria: 'Atlantic/Canary' },
    imagenes,
    { exportadoEn: '2026-10-10T16:00:00.000Z', versionAplicacion: '1.0.0' }
  )
}

async function importar(
  modo: string,
  configuracion: unknown,
  usuario: 'admin' | 'secretaria' = 'admin'
): Promise<{ status: number; cuerpo: RespuestaImportarConfiguracion }> {
  const respuesta = await peticionComo(usuario, POST, { method: 'POST', body: { modo, configuracion } })
  return { status: respuesta.status, cuerpo: await respuesta.json() }
}

describe('POST /api/club/importar-configuracion', () => {
  it('sin sesión responde 401', async () => {
    const respuesta = await peticionSinSesion(POST, { method: 'POST', body: { modo: 'aplicar', configuracion: fichero() } })
    expect(respuesta.status).toBe(401)
  })

  it('sin gestionarClub responde 403 y no cambia nada', async () => {
    const { status } = await importar('aplicar', fichero(), 'secretaria')
    expect(status).toBe(403)
    expect((await leerClub()).nombre).toBe('Club Voleibol Antes Importar')
  })

  it('con un modo desconocido responde 400', async () => {
    expect((await importar('borrar', fichero())).status).toBe(400)
  })

  it('previsualizar devuelve los cambios sin escribir nada', async () => {
    const { status, cuerpo } = await importar('previsualizar', fichero())

    expect(status).toBe(200)
    expect(cuerpo.ok).toBe(true)
    if (!cuerpo.ok) return
    expect(cuerpo.cambios).toEqual(
      expect.arrayContaining([
        { seccion: 'Identidad', campo: 'Nombre oficial', antes: 'Club Voleibol Antes Importar', despues: 'Club Voleibol Importado' },
        { seccion: 'Identidad', campo: 'Teléfono', antes: '600000000', despues: null },
        { seccion: 'Apariencia', campo: 'Color primario', antes: '#0F5A2A', despues: '#0B4A22' },
        { seccion: 'General', campo: 'Duración por defecto de entrenamiento', antes: '90 min', despues: '75 min' },
        { seccion: 'General', campo: 'Zona horaria', antes: 'Europe/Madrid', despues: 'Atlantic/Canary' },
      ])
    )
    expect((await leerClub()).nombre).toBe('Club Voleibol Antes Importar')
    expect(storageUpload).not.toHaveBeenCalled()
  })

  it('aplicar guarda identidad, paleta, duración y zona horaria; con imágenes null conserva las actuales', async () => {
    const { status, cuerpo } = await importar('aplicar', fichero())

    expect(status).toBe(200)
    expect(cuerpo).toEqual({ ok: true, avisos: [] })
    const club = await leerClub()
    expect(club.nombre).toBe('Club Voleibol Importado')
    expect(club.nombre_corto).toBe('Importado')
    expect(club.telefono).toBeNull()
    expect(club.web).toBe('https://www.importado.es')
    expect(club.paleta).toEqual(PALETA)
    expect(club.duracion_entrenamiento_minutos).toBe(75)
    expect(club.zona_horaria).toBe('Atlantic/Canary')
    expect(club.escudo_url).toBe(ESCUDO_ACTUAL)
    expect(club.login_imagen_url).toBe(LOGIN_ACTUAL)
    expect(storageRemove).not.toHaveBeenCalled()
  })

  it('una paleta igual a la de por defecto se guarda como NULL', async () => {
    await fijarClub({ paleta: JSON.stringify(PALETA) })
    const configuracion = { ...fichero(), apariencia: { paleta: PALETA_POR_DEFECTO } }

    expect((await importar('aplicar', configuracion)).status).toBe(200)
    expect((await leerClub()).paleta).toBeNull()
  })

  it('sustituye la imagen incrustada (recodificada) y borra la anterior tras guardar', async () => {
    const configuracion = fichero({
      escudo: { incluida: true, tipo: 'image/png', datos: await dataUriPng() },
      login: { incluida: false, motivo: 'No se ha podido incluir.' },
    })

    const { status, cuerpo } = await importar('aplicar', configuracion)

    expect(status).toBe(200)
    expect(cuerpo.ok && cuerpo.avisos).toEqual([
      'Imagen login: no viene en el archivo. Se conserva la actual; cárgala por separado en Ajustes › Identidad.',
    ])
    expect(storageUpload).toHaveBeenCalledTimes(1)
    const [ruta, contenido, opciones] = storageUpload.mock.calls[0]
    expect(ruta).toMatch(/^escudo-[0-9a-f-]+\.png$/)
    expect((await sharp(contenido).metadata()).format).toBe('png')
    expect(opciones.contentType).toBe('image/png')
    const club = await leerClub()
    expect(club.escudo_url).toBe(`${URL_BUCKET}${ruta}`)
    expect(club.login_imagen_url).toBe(LOGIN_ACTUAL)
    expect(storageRemove).toHaveBeenCalledWith(['escudo-actual.png'])
  })

  it('rechaza todo el fichero si una imagen no es una imagen real, sin subir ni cambiar nada', async () => {
    const configuracion = fichero({
      escudo: { incluida: true, tipo: 'image/png', datos: `data:image/png;base64,${Buffer.from('no soy un png').toString('base64')}` },
      login: null,
    })

    const { status, cuerpo } = await importar('aplicar', configuracion)

    expect(status).toBe(422)
    expect(cuerpo).toEqual({
      ok: false,
      error: 'El archivo no se puede importar.',
      errores: ['Escudo del club: el archivo no es una imagen PNG, JPG o WEBP válida.'],
    })
    expect(storageUpload).not.toHaveBeenCalled()
    expect((await leerClub()).nombre).toBe('Club Voleibol Antes Importar')
  })

  it('rechaza un valor no válido con el mismo mensaje que el formulario y no cambia nada', async () => {
    const configuracion = { ...fichero(), identidad: { ...IDENTIDAD, emailContacto: 'no-es-email' } }

    const { status, cuerpo } = await importar('aplicar', configuracion)

    expect(status).toBe(422)
    expect(cuerpo.ok || cuerpo.errores).toEqual(['Identidad › Email de contacto: Email no válido.'])
    expect((await leerClub()).nombre).toBe('Club Voleibol Antes Importar')
  })

  it('rechaza otro formato y una versión del esquema más nueva', async () => {
    const otro = await importar('previsualizar', { formato: 'otra-app', versionEsquema: 1 })
    expect(otro.status).toBe(422)
    const nueva = await importar('previsualizar', { ...fichero(), versionEsquema: 99 })
    expect(nueva.status).toBe(422)
    expect(nueva.cuerpo.ok || nueva.cuerpo.errores?.[0]).toMatch(/versión más nueva/)
  })

  it('si falla una subida, borra las ya subidas y no cambia la fila', async () => {
    storageUpload.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'caído' } })
    const datos = await dataUriPng()
    const configuracion = fichero({
      escudo: { incluida: true, tipo: 'image/png', datos },
      login: { incluida: true, tipo: 'image/png', datos },
    })

    const { status } = await importar('aplicar', configuracion)

    expect(status).toBe(500)
    const rutaEscudo = storageUpload.mock.calls[0][0]
    expect(storageRemove).toHaveBeenCalledWith([rutaEscudo])
    const club = await leerClub()
    expect(club.nombre).toBe('Club Voleibol Antes Importar')
    expect(club.escudo_url).toBe(ESCUDO_ACTUAL)
  })
})

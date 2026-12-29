import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest'
import sharp from 'sharp'
import { exportarConfiguracionClub } from '@/app/admin/ajustes/identidad/actions'
import { FORMATO_CONFIGURACION, VERSION_ESQUEMA_CONFIGURACION, type ConfiguracionPortable } from '@/lib/configuracionPortable'
import { MOTIVO_IMAGEN_NO_INCLUIDA } from '@/lib/imagenesClub'
import { accionComo } from '../setup/peticionComo'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Feature #677: exportarConfiguracionClub() contra la BD local real. Storage
// se simula (como en identidadClubActions.test.ts). La prueba cambia la fila
// única de `clubes`, que no es de prueba: se guarda entera antes y se
// restaura al terminar (docs/TESTING.md). La acción solo lee: no escribe
// ninguna fila.

const URL_BUCKET = 'http://127.0.0.1:54321/storage/v1/object/public/club/'
const storageDownload = vi.fn()
vi.mock('@/lib/supabaseAdmin', () => ({
  crearClienteSupabaseAdmin: () => ({ storage: { from: () => ({ download: storageDownload }) } }),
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
  storageDownload.mockReset()
})

async function fijarClub(valores: Record<string, unknown>) {
  const nombres = Object.keys(valores)
  await conTransaccionPropietario((client) =>
    client.query(`update clubes set ${nombres.map((nombre, i) => `"${nombre}" = $${i + 1}`).join(', ')}`, Object.values(valores))
  )
}

async function exportarComoAdmin(): Promise<ConfiguracionPortable> {
  const resultado = await accionComo('admin', () => exportarConfiguracionClub())
  expect(resultado.ok).toBe(true)
  if (!resultado.ok) throw new Error(resultado.error)
  return JSON.parse(resultado.contenido)
}

describe('exportarConfiguracionClub', () => {
  it('exporta los valores guardados de Identidad, Apariencia y General con formato y versión', async () => {
    await fijarClub({
      nombre: 'Club Voleibol Prueba Exportar',
      nombre_corto: 'Prueba Exportar',
      ciudad: 'Collado Villalba',
      fecha_constitucion: '2005-03-15',
      red_instagram: 'prueba',
      paleta: JSON.stringify({ primario: '#0f5a2a', secundario: '#F2C230', acento: '#111111', fondo: '#F5F5F0', tarjetas: '#FFFFFF', textoSecundario: '#555555', bordes: '#D8D5CF' }),
      duracion_entrenamiento_minutos: 75,
      zona_horaria: 'Atlantic/Canary',
      escudo_url: null,
      login_imagen_url: null,
    })

    const resultado = await accionComo('admin', () => exportarConfiguracionClub())

    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    expect(resultado.nombreArchivo).toMatch(/^configuracion-prueba-exportar-\d{4}-\d{2}-\d{2}\.json$/)
    const configuracion: ConfiguracionPortable = JSON.parse(resultado.contenido)
    expect(configuracion.formato).toBe(FORMATO_CONFIGURACION)
    expect(configuracion.versionEsquema).toBe(VERSION_ESQUEMA_CONFIGURACION)
    expect(Object.keys(configuracion).sort()).toEqual(
      ['apariencia', 'exportadoEn', 'formato', 'general', 'identidad', 'imagenes', 'versionAplicacion', 'versionEsquema'].sort()
    )
    expect(configuracion.identidad).toMatchObject({
      nombre: 'Club Voleibol Prueba Exportar',
      nombreCorto: 'Prueba Exportar',
      ciudad: 'Collado Villalba',
      fechaConstitucion: '2005-03-15',
      redInstagram: 'prueba',
    })
    expect(configuracion.apariencia.paleta?.primario).toBe('#0F5A2A')
    expect(configuracion.general).toEqual({ duracionEntrenamientoMinutos: 75, zonaHoraria: 'Atlantic/Canary' })
    expect(configuracion.imagenes).toEqual({ escudo: null, login: null })
  })

  it('no lleva el marcador en directo ni su credencial (feature #1108)', async () => {
    vi.stubEnv('MARCADOR_URL', 'https://marcador.example')
    vi.stubEnv('MARCADOR_TOKEN', 'credencial-de-prueba')
    await fijarClub({ marcador_directo: true })

    const resultado = await accionComo('admin', () => exportarConfiguracionClub())
    vi.unstubAllEnvs()

    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    expect(resultado.contenido).not.toMatch(/marcador|credencial-de-prueba/i)
  })

  it('la paleta por defecto (NULL) se exporta como null', async () => {
    await fijarClub({ paleta: null })

    expect((await exportarComoAdmin()).apariencia).toEqual({ paleta: null })
  })

  it('no incluye credenciales ni datos que no son de Ajustes', async () => {
    await fijarClub({ escudo_url: null, login_imagen_url: null, domicilio: 'Calle de Prueba 1', email_proteccion_datos: 'dpd@prueba.es', razon_social: 'Razón Prueba' })

    const contenido = JSON.stringify(await exportarComoAdmin())

    expect(contenido).not.toMatch(/Calle de Prueba|dpd@prueba|Razón Prueba/)
    expect(contenido).not.toMatch(/password|contrasena|token|secret|hash|usuario/i)
  })

  it('incrusta las imágenes del bucket recodificadas', async () => {
    const enBucket = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: '#0F5A2A' } }).png().toBuffer()
    storageDownload.mockResolvedValue({ data: new Blob([new Uint8Array(enBucket)]), error: null })
    await fijarClub({ escudo_url: `${URL_BUCKET}escudo-abc.png`, login_imagen_url: `${URL_BUCKET}login-abc.png` })

    const { escudo, login } = (await exportarComoAdmin()).imagenes

    expect(storageDownload).toHaveBeenCalledWith('escudo-abc.png')
    expect(storageDownload).toHaveBeenCalledWith('login-abc.png')
    expect(escudo).toMatchObject({ incluida: true, tipo: 'image/png' })
    expect(login).toMatchObject({ incluida: true, tipo: 'image/jpeg' })
    if (!escudo?.incluida || !login?.incluida) return
    expect(escudo.datos.startsWith('data:image/png;base64,')).toBe(true)
    const metaEscudo = await sharp(Buffer.from(escudo.datos.split(',')[1], 'base64')).metadata()
    expect(Math.max(metaEscudo.width!, metaEscudo.height!)).toBeLessThanOrEqual(512)
    const metaLogin = await sharp(Buffer.from(login.datos.split(',')[1], 'base64')).metadata()
    expect(metaLogin.format).toBe('jpeg')
    expect(metaLogin.width).toBe(1600)
  })

  it('una imagen que no se puede leer no rompe la exportación: se indica que se cargue aparte', async () => {
    storageDownload.mockResolvedValue({ data: null, error: { message: 'not found' } })
    await fijarClub({ escudo_url: 'https://otro-sitio.example/escudo.png', login_imagen_url: `${URL_BUCKET}login-borrada.jpg` })

    const { escudo, login } = (await exportarComoAdmin()).imagenes

    expect(escudo).toEqual({ incluida: false, motivo: MOTIVO_IMAGEN_NO_INCLUIDA })
    expect(login).toEqual({ incluida: false, motivo: MOTIVO_IMAGEN_NO_INCLUIDA })
  })

  it.each(['directorTecnico', 'secretaria', 'responsableMaterial'] as const)('%s no puede exportar', async (usuario) => {
    expect(await accionComo(usuario, () => exportarConfiguracionClub())).toEqual({
      ok: false,
      error: 'No tienes permiso para exportar la configuración del club.',
    })
  })
})

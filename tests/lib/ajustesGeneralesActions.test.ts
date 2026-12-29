import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest'
import { guardarAjustesGenerales } from '@/app/admin/ajustes/general/actions'
import { obtenerDuracionEntrenamientoClub, obtenerMarcadorDirectoClub, obtenerZonaClub } from '@/lib/club'
import { accionComo } from '../setup/peticionComo'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Features #674, #720 y #1108 (Ajustes › General): guardarAjustesGenerales() contra
// la BD local real. Modifica `clubes.duracion_entrenamiento_minutos`,
// `clubes.zona_horaria` y `clubes.marcador_directo` de la fila única, que no es de prueba: se guardan
// antes y se restauran al terminar (docs/TESTING.md).


let duracionOriginal: number
let zonaOriginal: string
let marcadorOriginal: boolean

beforeAll(async () => {
  duracionOriginal = await obtenerDuracionEntrenamientoClub()
  zonaOriginal = await obtenerZonaClub()
  marcadorOriginal = await obtenerMarcadorDirectoClub()
})

afterAll(async () => {
  await conTransaccionPropietario((client) =>
    client.query('update clubes set duracion_entrenamiento_minutos = $1, zona_horaria = $2, marcador_directo = $3', [
      duracionOriginal,
      zonaOriginal,
      marcadorOriginal,
    ])
  )
})

const MADRID = 'Europe/Madrid'

describe('guardarAjustesGenerales', () => {
  it('el admin guarda la duración y la zona, y se leen después', async () => {
    const resultado = await accionComo('admin', () =>
      guardarAjustesGenerales({ duracionEntrenamientoMinutos: 75, zonaHoraria: 'Atlantic/Canary', marcadorDirecto: false })
    )

    expect(resultado).toEqual({ ok: true, duracionEntrenamientoMinutos: 75, zonaHoraria: 'Atlantic/Canary', marcadorDirecto: false })
    expect(await obtenerDuracionEntrenamientoClub()).toBe(75)
    expect(await obtenerZonaClub()).toBe('Atlantic/Canary')
  })

  it.each(['', '10', '200', '60.5', 'abc'])('rechaza la duración %j sin tocar la BD', async (valor) => {
    await accionComo('admin', () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: 60, zonaHoraria: MADRID, marcadorDirecto: false }))

    const resultado = await accionComo('admin', () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: valor, zonaHoraria: MADRID, marcadorDirecto: false }))

    expect(resultado).toMatchObject({ ok: false, errorDuracion: expect.any(String) })
    expect(await obtenerDuracionEntrenamientoClub()).toBe(60)
  })

  it.each(['', 'Marte/Olimpo', 'europe madrid', 42])('rechaza la zona %j sin tocar la BD', async (valor) => {
    await accionComo('admin', () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: 60, zonaHoraria: MADRID, marcadorDirecto: false }))

    const resultado = await accionComo('admin', () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: 90, zonaHoraria: valor, marcadorDirecto: false }))

    expect(resultado).toMatchObject({ ok: false, errorZona: 'Elige una zona horaria de la lista.' })
    expect(await obtenerZonaClub()).toBe(MADRID)
    expect(await obtenerDuracionEntrenamientoClub()).toBe(60)
  })

  it('la base de datos impone el mismo rango de duración (CHECK)', async () => {
    await expect(
      conTransaccionPropietario((client) => client.query('update clubes set duracion_entrenamiento_minutos = 181'))
    ).rejects.toThrow(/clubes_duracion_entrenamiento_rango/)
  })

  it('la base de datos solo admite zonas que conoce Postgres (CHECK)', async () => {
    await expect(
      conTransaccionPropietario((client) => client.query(`update clubes set zona_horaria = 'Marte/Olimpo'`))
    ).rejects.toThrow(/clubes_zona_horaria_valida/)
  })

  it.each(['secretaria', 'directorTecnico', 'entrenadorPrincipal'] as const)('%s no puede guardar', async (usuario) => {
    await accionComo('admin', () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: 60, zonaHoraria: MADRID, marcadorDirecto: false }))

    const resultado = await accionComo(usuario, () =>
      guardarAjustesGenerales({ duracionEntrenamientoMinutos: 120, zonaHoraria: 'Atlantic/Canary', marcadorDirecto: false })
    )

    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para cambiar la configuración del club.' })
    expect(await obtenerDuracionEntrenamientoClub()).toBe(60)
    expect(await obtenerZonaClub()).toBe(MADRID)
  })
})

describe('guardarAjustesGenerales: marcador en directo', () => {
  const guardar = (usuario: Parameters<typeof accionComo>[0], marcadorDirecto: unknown) =>
    accionComo(usuario, () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: 60, zonaHoraria: MADRID, marcadorDirecto }))

  function conConexion(hay: boolean) {
    vi.stubEnv('MARCADOR_URL', hay ? 'https://marcador.example' : '')
    vi.stubEnv('MARCADOR_TOKEN', hay ? 'credencial-de-prueba' : '')
  }

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('el admin lo activa y lo desactiva', async () => {
    conConexion(true)

    expect(await guardar('admin', true)).toMatchObject({ ok: true, marcadorDirecto: true })
    expect(await obtenerMarcadorDirectoClub()).toBe(true)

    expect(await guardar('admin', false)).toMatchObject({ ok: true, marcadorDirecto: false })
    expect(await obtenerMarcadorDirectoClub()).toBe(false)
  })

  it('sin las variables no se puede activar', async () => {
    conConexion(false)
    await guardar('admin', false)

    expect(await guardar('admin', true)).toEqual({ ok: false, error: 'Falta configurar la conexión con el marcador' })
    expect(await obtenerMarcadorDirectoClub()).toBe(false)
  })

  it('activado antes y sin las variables, se pueden guardar los demás ajustes', async () => {
    conConexion(true)
    await guardar('admin', true)
    conConexion(false)

    expect(await guardar('admin', true)).toMatchObject({ ok: true, marcadorDirecto: true })
  })

  it.each([undefined, 'true', 1])('rechaza %j como valor', async (valor) => {
    conConexion(true)
    await guardar('admin', false)

    expect(await guardar('admin', valor)).toMatchObject({ ok: false })
    expect(await obtenerMarcadorDirectoClub()).toBe(false)
  })

  it.each(['secretaria', 'directorTecnico', 'entrenadorPrincipal'] as const)('%s no lo puede activar', async (usuario) => {
    conConexion(true)
    await guardar('admin', false)

    expect(await guardar(usuario, true)).toEqual({ ok: false, error: 'No tienes permiso para cambiar la configuración del club.' })
    expect(await obtenerMarcadorDirectoClub()).toBe(false)
  })
})

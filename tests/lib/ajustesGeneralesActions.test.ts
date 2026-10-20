import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { guardarAjustesGenerales } from '@/app/admin/ajustes/general/actions'
import { obtenerDuracionEntrenamientoClub, obtenerZonaClub } from '@/lib/club'
import { accionComo } from '../setup/peticionComo'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Features #674 y #720 (Ajustes › General): guardarAjustesGenerales() contra
// la BD local real. Modifica `clubes.duracion_entrenamiento_minutos` y
// `clubes.zona_horaria` de la fila única, que no es de prueba: se guardan
// antes y se restauran al terminar (docs/TESTING.md).

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

let duracionOriginal: number
let zonaOriginal: string

beforeAll(async () => {
  duracionOriginal = await obtenerDuracionEntrenamientoClub()
  zonaOriginal = await obtenerZonaClub()
})

afterAll(async () => {
  await conTransaccionPropietario((client) =>
    client.query('update clubes set duracion_entrenamiento_minutos = $1, zona_horaria = $2', [duracionOriginal, zonaOriginal])
  )
})

const MADRID = 'Europe/Madrid'

describe('guardarAjustesGenerales', () => {
  it('el admin guarda la duración y la zona, y se leen después', async () => {
    const resultado = await accionComo('admin', () =>
      guardarAjustesGenerales({ duracionEntrenamientoMinutos: 75, zonaHoraria: 'Atlantic/Canary' })
    )

    expect(resultado).toEqual({ ok: true, duracionEntrenamientoMinutos: 75, zonaHoraria: 'Atlantic/Canary' })
    expect(await obtenerDuracionEntrenamientoClub()).toBe(75)
    expect(await obtenerZonaClub()).toBe('Atlantic/Canary')
  })

  it.each(['', '10', '200', '60.5', 'abc'])('rechaza la duración %j sin tocar la BD', async (valor) => {
    await accionComo('admin', () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: 60, zonaHoraria: MADRID }))

    const resultado = await accionComo('admin', () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: valor, zonaHoraria: MADRID }))

    expect(resultado).toMatchObject({ ok: false, errorDuracion: expect.any(String) })
    expect(await obtenerDuracionEntrenamientoClub()).toBe(60)
  })

  it.each(['', 'Marte/Olimpo', 'europe madrid', 42])('rechaza la zona %j sin tocar la BD', async (valor) => {
    await accionComo('admin', () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: 60, zonaHoraria: MADRID }))

    const resultado = await accionComo('admin', () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: 90, zonaHoraria: valor }))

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
    await accionComo('admin', () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: 60, zonaHoraria: MADRID }))

    const resultado = await accionComo(usuario, () =>
      guardarAjustesGenerales({ duracionEntrenamientoMinutos: 120, zonaHoraria: 'Atlantic/Canary' })
    )

    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para cambiar la configuración del club.' })
    expect(await obtenerDuracionEntrenamientoClub()).toBe(60)
    expect(await obtenerZonaClub()).toBe(MADRID)
  })
})

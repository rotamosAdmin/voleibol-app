import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { guardarAjustesGenerales } from '@/app/admin/ajustes/general/actions'
import { obtenerDuracionEntrenamientoClub } from '@/lib/club'
import { accionComo } from '../setup/peticionComo'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Feature #674 (Ajustes › General): guardarAjustesGenerales() contra la BD
// local real. Modifica `clubes.duracion_entrenamiento_minutos` de la fila
// única, que no es de prueba: se guarda antes y se restaura al terminar
// (docs/TESTING.md).

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

let duracionOriginal: number

beforeAll(async () => {
  duracionOriginal = await obtenerDuracionEntrenamientoClub()
})

afterAll(async () => {
  await conTransaccionPropietario((client) =>
    client.query('update clubes set duracion_entrenamiento_minutos = $1', [duracionOriginal])
  )
})

describe('guardarAjustesGenerales', () => {
  it('el admin guarda la duración y se lee después', async () => {
    const resultado = await accionComo('admin', () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: 75 }))

    expect(resultado).toEqual({ ok: true, duracionEntrenamientoMinutos: 75 })
    expect(await obtenerDuracionEntrenamientoClub()).toBe(75)
  })

  it.each(['', '10', '200', '60.5', 'abc'])('rechaza %j sin tocar la BD', async (valor) => {
    await accionComo('admin', () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: 60 }))

    const resultado = await accionComo('admin', () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: valor }))

    expect(resultado).toMatchObject({ ok: false, errorDuracion: expect.any(String) })
    expect(await obtenerDuracionEntrenamientoClub()).toBe(60)
  })

  it('la base de datos impone el mismo rango (CHECK)', async () => {
    await expect(
      conTransaccionPropietario((client) => client.query('update clubes set duracion_entrenamiento_minutos = 181'))
    ).rejects.toThrow(/clubes_duracion_entrenamiento_rango/)
  })

  it.each(['secretaria', 'directorTecnico', 'entrenadorPrincipal'] as const)('%s no puede guardar', async (usuario) => {
    await accionComo('admin', () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: 60 }))

    const resultado = await accionComo(usuario, () => guardarAjustesGenerales({ duracionEntrenamientoMinutos: 120 }))

    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para cambiar la configuración del club.' })
    expect(await obtenerDuracionEntrenamientoClub()).toBe(60)
  })
})

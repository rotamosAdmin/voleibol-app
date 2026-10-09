import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { guardarPaletaClub } from '@/app/admin/ajustes/apariencia/actions'
import { obtenerPaletaClub } from '@/lib/club'
import { PALETA_POR_DEFECTO } from '@/lib/paletaClub'
import { accionComo } from '../setup/peticionComo'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Feature #673 (Ajustes › Apariencia): guardarPaletaClub() contra la BD
// local real. Modifica `clubes.paleta` de la fila única, que no es de
// prueba: se guarda antes y se restaura al terminar (docs/TESTING.md).

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

let paletaOriginal: unknown

beforeAll(async () => {
  paletaOriginal = await conTransaccionPropietario(async (client) => (await client.query('select paleta from clubes limit 1')).rows[0].paleta)
})

afterAll(async () => {
  await conTransaccionPropietario((client) =>
    client.query('update clubes set paleta = $1', [paletaOriginal === null ? null : JSON.stringify(paletaOriginal)])
  )
})

async function paletaEnBD(): Promise<unknown> {
  return conTransaccionPropietario(async (client) => (await client.query('select paleta from clubes limit 1')).rows[0].paleta)
}

describe('guardarPaletaClub', () => {
  it('el admin guarda la paleta normalizada y se aplica al leerla', async () => {
    const resultado = await accionComo('admin', () => guardarPaletaClub({ ...PALETA_POR_DEFECTO, primario: '#1e3a8a' }))

    expect(resultado).toEqual({ ok: true, paleta: { ...PALETA_POR_DEFECTO, primario: '#1E3A8A' } })
    expect(await paletaEnBD()).toEqual({ ...PALETA_POR_DEFECTO, primario: '#1E3A8A' })
    expect(await obtenerPaletaClub()).toEqual({ paleta: { ...PALETA_POR_DEFECTO, primario: '#1E3A8A' }, personalizada: true })
  })

  it('la paleta por defecto se guarda como NULL (restaurar)', async () => {
    await accionComo('admin', () => guardarPaletaClub({ ...PALETA_POR_DEFECTO, primario: '#1E3A8A' }))

    const resultado = await accionComo('admin', () => guardarPaletaClub(PALETA_POR_DEFECTO))

    expect(resultado.ok).toBe(true)
    expect(await paletaEnBD()).toBeNull()
    expect(await obtenerPaletaClub()).toEqual({ paleta: PALETA_POR_DEFECTO, personalizada: false })
  })

  it('rechaza colores inválidos y textos sin contraste sin tocar la BD', async () => {
    await accionComo('admin', () => guardarPaletaClub(PALETA_POR_DEFECTO))

    const invalido = await accionComo('admin', () => guardarPaletaClub({ ...PALETA_POR_DEFECTO, fondo: 'red;}</style>' }))
    expect(invalido).toMatchObject({ ok: false, errores: { fondo: expect.any(String) } })

    const sinContraste = await accionComo('admin', () => guardarPaletaClub({ ...PALETA_POR_DEFECTO, primario: '#8CC63F' }))
    expect(sinContraste).toMatchObject({ ok: false, errores: { primario: expect.stringMatching(/Texto blanco/) } })

    expect(await paletaEnBD()).toBeNull()
  })

  it.each(['secretaria', 'directorTecnico', 'entrenadorPrincipal'] as const)('%s no puede guardar', async (usuario) => {
    await accionComo('admin', () => guardarPaletaClub(PALETA_POR_DEFECTO))

    const resultado = await accionComo(usuario, () => guardarPaletaClub({ ...PALETA_POR_DEFECTO, primario: '#1E3A8A' }))

    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para cambiar la apariencia del club.' })
    expect(await paletaEnBD()).toBeNull()
  })
})

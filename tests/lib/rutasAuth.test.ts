import { describe, it, expect } from 'vitest'
import PaginaInicio from '@/app/page'
import LayoutAdmin from '@/app/admin/layout'
import LayoutEntrenador from '@/app/entrenador/layout'
import { accionComo } from '../setup/peticionComo'

// Regresión de la techdebt #173: estas 3 puertas de acceso leían
// perfiles.rol/nombre vía PostgREST para decidir a dónde redirigir — sin el
// fallback de app_current_user_id() a auth.uid(), la lectura fallaba y un
// admin dejaba de llegar nunca a /admin (quedaba siempre en /entrenador, o
// no se le echaba de /admin ni de vuelta a él desde /entrenador).

async function capturarRedirect(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn()
  } catch (error: unknown) {
    const digest = (error as { digest?: unknown })?.digest
    if (typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT')) {
      return digest.split(';')[2]
    }
    throw error
  }
  throw new Error('Se esperaba un redirect y no se ha producido ninguno')
}

describe('PaginaInicio (raíz)', () => {
  it('redirige a un admin a /admin', async () => {
    const destino = await capturarRedirect(() => accionComo('admin', () => PaginaInicio()))
    expect(destino).toBe('/admin')
  })

  it('redirige a un entrenador a /entrenador', async () => {
    const destino = await capturarRedirect(() => accionComo('entrenadorAjeno', () => PaginaInicio()))
    expect(destino).toBe('/entrenador')
  })
})

describe('LayoutAdmin', () => {
  it('deja pasar a un admin', async () => {
    await expect(accionComo('admin', () => LayoutAdmin({ children: null }))).resolves.toBeTruthy()
  })

  it('redirige a un entrenador (no admin) a /', async () => {
    const destino = await capturarRedirect(() => accionComo('entrenadorAjeno', () => LayoutAdmin({ children: null })))
    expect(destino).toBe('/')
  })
})

describe('LayoutEntrenador', () => {
  it('deja pasar a un entrenador', async () => {
    await expect(
      accionComo('entrenadorAjeno', () => LayoutEntrenador({ children: null }))
    ).resolves.toBeTruthy()
  })

  it('redirige a un admin a /admin', async () => {
    const destino = await capturarRedirect(() => accionComo('admin', () => LayoutEntrenador({ children: null })))
    expect(destino).toBe('/admin')
  })
})

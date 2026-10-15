import { describe, it, expect } from 'vitest'
import LayoutAjustes from '@/app/admin/ajustes/layout'
import PaginaAjustes from '@/app/admin/ajustes/page'
import PaginaAjustesIdentidad from '@/app/admin/ajustes/identidad/page'
import PaginaAjustesApariencia from '@/app/admin/ajustes/apariencia/page'
import PaginaAjustesGeneral from '@/app/admin/ajustes/general/page'
import PaginaAjustesAdministrador from '@/app/admin/ajustes/administrador/page'
import PaginaAjustesPatrocinadores from '@/app/admin/ajustes/patrocinadores/page'
import { accionComo } from '../setup/peticionComo'

// Feature #670: Ajustes es solo del admin (`gestionarClub`) — el layout y
// cada pestaña lo exigen en el servidor, no solo el menú.

async function capturarRedirect(fn: () => unknown): Promise<string> {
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

const PAGINAS = [
  PaginaAjustesIdentidad,
  PaginaAjustesApariencia,
  PaginaAjustesGeneral,
  PaginaAjustesAdministrador,
  PaginaAjustesPatrocinadores,
]

describe('Ajustes (permisos)', () => {
  it('un admin entra en el layout y en las cinco pestañas', async () => {
    await expect(accionComo('admin', () => LayoutAjustes({ children: null }))).resolves.toBeTruthy()
    for (const Pagina of PAGINAS) {
      await expect(accionComo('admin', () => Pagina())).resolves.toBeTruthy()
    }
  })

  it.each([
    ['directorTecnico', '/admin'],
    ['secretaria', '/admin/personas'],
    ['responsableMaterial', '/admin/operaciones'],
  ] as const)('%s no entra: redirige a %s', async (usuario, ruta) => {
    expect(await capturarRedirect(() => accionComo(usuario, () => LayoutAjustes({ children: null })))).toBe(ruta)
    for (const Pagina of PAGINAS) {
      expect(await capturarRedirect(() => accionComo(usuario, () => Pagina()))).toBe(ruta)
    }
  })

  it('/admin/ajustes abre la pestaña Identidad', async () => {
    expect(await capturarRedirect(() => PaginaAjustes())).toBe('/admin/ajustes/identidad')
  })
})

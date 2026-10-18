import { describe, it, expect } from 'vitest'
import LayoutAdmin from '@/app/admin/layout'
import PaginaInicio from '@/app/page'
import { accionComo } from '../setup/peticionComo'
import { contieneTexto } from '../setup/contieneTexto'

// Feature #581: el menú de Administración se filtra por el permiso de cada
// entrada, y el aterrizaje depende de los permisos (rutaInicial()).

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

describe('LayoutAdmin', () => {
  it('un admin ve todas las secciones', async () => {
    const elemento = await accionComo('admin', () => LayoutAdmin({ children: null }))

    for (const ruta of ['/admin/temporadas', '/admin/personas', '/admin/operaciones', '/admin/mas', '/privacidad', '/admin/ajustes']) {
      expect(contieneTexto(elemento, ruta)).toBe(true)
    }
  })

  // Feature #863: `visibles()` reconstruye cada item; si no copia `modal`, el
  // sidebar de desktop navega a /privacidad en vez de abrir la modal.
  it('Privacidad llega al sidebar con modal: "privacidad"', async () => {
    const elemento = await accionComo('admin', () => LayoutAdmin({ children: null }))

    const items: { href: string; modal?: string }[] = []
    const recorrer = (nodo: unknown): void => {
      if (Array.isArray(nodo)) return nodo.forEach(recorrer)
      if (!nodo || typeof nodo !== 'object') return
      const props = (nodo as { props?: Record<string, unknown> }).props
      if (!props) return
      for (const valor of Object.values(props)) {
        if (Array.isArray(valor) && valor.every((v) => v && typeof v === 'object' && 'href' in v)) {
          items.push(...(valor as { href: string; modal?: string }[]))
        } else if (valor && typeof valor === 'object') {
          if ('items' in (valor as object)) recorrer({ props: valor })
          else recorrer(valor)
        }
      }
    }
    recorrer(elemento)

    const privacidad = items.filter((item) => item.href === '/privacidad')
    expect(privacidad.length).toBeGreaterThan(0)
    expect(privacidad.every((item) => item.modal === 'privacidad')).toBe(true)
  })

  it('una secretaria solo ve Personas y Privacidad', async () => {
    const elemento = await accionComo('secretaria', () => LayoutAdmin({ children: null }))

    expect(contieneTexto(elemento, '/admin/personas')).toBe(true)
    expect(contieneTexto(elemento, '/privacidad')).toBe(true)
    for (const ruta of ['/admin/temporadas', '/admin/pabellones', '/admin/cuadrante', '/admin/operaciones', '/admin/reasignaciones', '/admin/estadisticas', '/admin/mas', 'Resumen', '/admin/ajustes']) {
      expect(contieneTexto(elemento, ruta)).toBe(false)
    }
  })

  it('un director técnico ve todo salvo Personas (feature #603)', async () => {
    const elemento = await accionComo('directorTecnico', () => LayoutAdmin({ children: null }))

    for (const ruta of ['Resumen', '/admin/temporadas', '/admin/pabellones', '/admin/cuadrante', '/admin/operaciones', '/admin/reasignaciones', '/admin/estadisticas', '/admin/mas', '/privacidad']) {
      expect(contieneTexto(elemento, ruta)).toBe(true)
    }
    expect(contieneTexto(elemento, '/admin/personas')).toBe(false)
    // Feature #670: Ajustes es solo del admin.
    expect(contieneTexto(elemento, '/admin/ajustes')).toBe(false)
  })

  it('un responsable de material ve Pabellones, Operaciones, Estadísticas y Privacidad (feature #604)', async () => {
    const elemento = await accionComo('responsableMaterial', () => LayoutAdmin({ children: null }))

    for (const ruta of ['/admin/pabellones', '/admin/operaciones', '/admin/estadisticas', '/privacidad']) {
      expect(contieneTexto(elemento, ruta)).toBe(true)
    }
    for (const ruta of ['Resumen', '/admin/temporadas', '/admin/cuadrante', '/admin/personas', '/admin/reasignaciones', '/admin/mas']) {
      expect(contieneTexto(elemento, ruta)).toBe(false)
    }
  })

  it('un director técnico no tiene tabs de móvil duplicadas con "Más" (feature #604)', async () => {
    const elemento = (await accionComo('directorTecnico', () => LayoutAdmin({ children: null }))) as { props: { tabsMobile: { href: string }[] } }
    expect(elemento.props.tabsMobile.map((tab) => tab.href)).toEqual(['/admin', '/admin/temporadas', '/admin/mas'])
  })

  it('un entrenador no entra en Administración', async () => {
    expect(await capturarRedirect(() => accionComo('entrenadorPrincipal', () => LayoutAdmin({ children: null })))).toBe('/')
  })
})

describe('PaginaInicio (aterrizaje)', () => {
  it.each([
    ['admin', '/admin'],
    ['secretaria', '/admin/personas'],
    ['directorTecnico', '/admin'],
    ['responsableMaterial', '/admin/operaciones'],
    ['entrenadorPrincipal', '/entrenador'],
  ] as const)('%s aterriza en %s', async (usuario, ruta) => {
    expect(await capturarRedirect(() => accionComo(usuario, () => PaginaInicio()))).toBe(ruta)
  })
})

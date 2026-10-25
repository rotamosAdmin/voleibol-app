import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'

// RTL no limpia el DOM entre tests por sí sola en Vitest sin `globals: true`
// (a diferencia de Jest) — sin esto, un componente montado en un test queda
// en el documento y contamina las búsquedas (getByText, etc.) del siguiente.
// Los stubs se quitan aquí, DESPUÉS de desmontar: un fichero de test no lleva
// su propio `afterEach(vi.unstubAllGlobals)`, porque Vitest lo ejecutaría
// antes que este (los `afterEach` van en orden inverso) y el desmontaje
// correría ya sin `fetch` ni `matchMedia` simulados (bugfix #1023; lo vigila
// tests/lib/testsComponentesSinUnstubPropio.test.ts).
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

// Varios componentes (BotonCancelarCuadrante, FilaHorarioEquipo...) disparan
// `fetch()` a rutas de notificación "sin bloquear" (`.catch(() => {})`, no
// esperan la respuesta). Un `fetch` global por defecto evita que esas
// llamadas revienten en jsdom (no hay red real); cada test puede sobrescribir
// el mock con `vi.mocked(fetch)` si necesita comprobar la llamada en concreto.
beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve({ ok: true, json: async () => ({}) } as Response))
  )
})

// jsdom no implementa ResizeObserver. Varios componentes lo usan para medir
// contenedores ya renderizados (`DeportistaGridPrincipal`, `MiEquipoCard`,
// `CarruselPatrocinadores`..., issue #504); sin este stub, montarlos en un
// test revienta con "ResizeObserver is not defined" al primer `useEffect`.
// Es un stub inerte (no dispara el callback): el valor medido en jsdom no es
// representativo de un layout real, así que los tests de estos componentes
// verifican el respaldo/estado inicial, no el resultado de una medición
// concreta. Se instala una vez para todo el fichero, no con `vi.stubGlobal`
// en cada test (bugfix #1023): así `vi.unstubAllGlobals()` no lo quita y un
// efecto de montaje que React ejecuta al desmontar, después de quitar los
// stubs, lo sigue encontrando. Un test puede sustituirlo con `vi.stubGlobal`;
// al acabar vuelve este.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'

// RTL no limpia el DOM entre tests por sí sola en Vitest sin `globals: true`
// (a diferencia de Jest) — sin esto, un componente montado en un test queda
// en el documento y contamina las búsquedas (getByText, etc.) del siguiente.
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
// contenedores ya renderizados (`DeportistaGridPrincipal`, `MiEquipoCard`...,
// issue #504); sin este stub, montarlos en un test revienta con
// "ResizeObserver is not defined" al primer `useEffect`. Es un stub inerte
// (no dispara el callback): el valor medido en jsdom no es representativo de
// un layout real, así que los tests de estos componentes verifican el
// respaldo/estado inicial, no el resultado de una medición concreta.
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
})

import { beforeEach, vi } from 'vitest'
import { refresh } from 'next/cache'

/**
 * `revalidatePath()` y `refresh()` (`next/cache`) solo funcionan dentro de una
 * Server Action o un Route Handler real: fuera lanzan ("used outside a
 * request scope"). Al invocar una acción directamente desde un test no hay
 * esa petición, así que se sustituyen por espías.
 *
 * Los tests que quieren comprobar que una acción refresca la pantalla
 * importan `refresh` de 'next/cache' y miran `vi.mocked(refresh)`. Cargado
 * como setupFile de Vitest para que el mock exista antes de que cualquier
 * test importe una acción; no hace falta repetir `vi.mock('next/cache')`.
 */
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  refresh: vi.fn(),
}))

// Cada test parte sin llamadas previas: sus aserciones sobre `refresh()` no
// dependen del orden.
beforeEach(() => {
  vi.mocked(refresh).mockClear()
})

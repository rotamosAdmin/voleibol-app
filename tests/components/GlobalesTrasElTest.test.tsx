import { useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi } from 'vitest'

// Bugfix #1023: quitar los stubs (`vi.unstubAllGlobals()`) antes de desmontar
// no puede dejar sin `ResizeObserver` a un efecto de montaje que React aún
// tenía pendiente. Pasaba con un `afterEach` propio del fichero de test, que
// Vitest ejecuta antes que el de tests/components/setup/setupTests.ts y su
// `cleanup()`. El planificador de React cede el hilo tras unos 5 ms: con la
// máquina cargada, un renderizado lento se confirma, `findBy…` (un
// MutationObserver) despierta al test y este termina con los efectos sin
// ejecutar; el desmontaje los ejecuta entonces, ya sin stubs.

/** Espera activa: ocupa el hilo como un renderizado lento con la máquina cargada. */
function ocuparHilo(ms: number) {
  const fin = performance.now() + ms
  while (performance.now() < fin) {
    // a propósito
  }
}

/** Un renderizado de 20 ms basta para que el planificador ceda entre la confirmación y los efectos. */
function RenderizadoLento({ alMontar }: { alMontar: (tipo: string) => void }) {
  ocuparHilo(20)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    alMontar(typeof ResizeObserver)
    const ro = new ResizeObserver(() => {})
    ro.observe(ref.current!)
    return () => ro.disconnect()
  }, [alMontar])
  return <div ref={ref}>con medida</div>
}

describe('globales de los tests de componentes (bugfix #1023)', () => {
  it('ResizeObserver sigue existiendo para un efecto que se ejecuta al desmontar, después de quitar los stubs', async () => {
    const entorno = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    const previo = entorno.IS_REACT_ACT_ENVIRONMENT
    entorno.IS_REACT_ACT_ENVIRONMENT = false
    const contenedor = document.createElement('div')
    document.body.appendChild(contenedor)
    const vistos: string[] = []
    try {
      const root = createRoot(contenedor)
      const confirmado = new Promise<void>((resolver) => {
        const observador = new MutationObserver(() => {
          observador.disconnect()
          resolver()
        })
        observador.observe(contenedor, { childList: true })
      })
      root.render(<RenderizadoLento alMontar={(tipo) => vistos.push(tipo)} />)
      await confirmado
      // Como el `afterEach` de un fichero de test, que va antes que el `cleanup()` del setup.
      vi.unstubAllGlobals()
      root.unmount()
      expect(vistos).toEqual(['function'])
    } finally {
      contenedor.remove()
      entorno.IS_REACT_ACT_ENVIRONMENT = previo
    }
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const after = vi.fn()
vi.mock('next/server', () => ({ after: (tarea: () => unknown) => after(tarea) }))

import { enSegundoPlano } from '@/lib/segundoPlano'

describe('enSegundoPlano', () => {
  let error: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    after.mockReset()
    error = vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => error.mockRestore())

  it('delega la tarea en after() sin ejecutarla antes de la respuesta', () => {
    const tarea = vi.fn().mockResolvedValue(undefined)
    enSegundoPlano('prueba', tarea)
    expect(after).toHaveBeenCalledTimes(1)
    expect(tarea).not.toHaveBeenCalled()
  })

  it('registra el fallo con la etiqueta y sin el mensaje del error', async () => {
    enSegundoPlano('aviso', () => Promise.reject(new Error('smtp a persona@ejemplo.es')))
    await after.mock.calls[0][0]()
    expect(error).toHaveBeenCalledTimes(1)
    const registro = String(error.mock.calls[0][0])
    expect(registro).toContain('aviso')
    expect(registro).not.toContain('persona@ejemplo.es')
  })

  it('fuera de una petición (after lanza) ejecuta la tarea al momento', async () => {
    after.mockImplementation(() => {
      throw new Error('`after` was called outside a request scope')
    })
    const tarea = vi.fn().mockResolvedValue(undefined)
    enSegundoPlano('script', tarea)
    await Promise.resolve()
    expect(tarea).toHaveBeenCalledTimes(1)
  })
})

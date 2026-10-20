import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/purgar-datos-vencidos/route'
import { purgarDatosVencidos } from '@/lib/compliance/purgarDatosVencidos'

// Feature #585: las reglas de purga las prueba
// tests/lib/purgarDatosVencidos.test.ts; aquí, solo el secreto y la
// respuesta del endpoint.
vi.mock('@/lib/compliance/purgarDatosVencidos', () => ({
  purgarDatosVencidos: vi.fn(async () => ({ reglas: 3 })),
}))

const SECRETO = 'secreto-de-prueba'

function peticion(cabeceraAuth: string | null) {
  const headers = new Headers()
  if (cabeceraAuth !== null) headers.set('authorization', cabeceraAuth)
  return new Request('http://localhost/api/purgar-datos-vencidos', { method: 'POST', headers })
}

beforeEach(() => {
  process.env.CRON_SECRET = SECRETO
  vi.mocked(purgarDatosVencidos).mockClear()
})

afterEach(() => {
  delete process.env.CRON_SECRET
})

describe('POST /api/purgar-datos-vencidos', () => {
  it('rechaza la petición sin cabecera, con otro secreto o sin CRON_SECRET en el servidor', async () => {
    expect((await POST(peticion(null))).status).toBe(401)
    expect((await POST(peticion('Bearer secreto-incorrecto'))).status).toBe(401)
    delete process.env.CRON_SECRET
    expect((await POST(peticion(`Bearer ${SECRETO}`))).status).toBe(401)
    expect(purgarDatosVencidos).not.toHaveBeenCalled()
  })

  it('con el secreto correcto, purga y responde con el recuento', async () => {
    const response = await POST(peticion(`Bearer ${SECRETO}`))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, purgado: { reglas: 3 } })
  })
})

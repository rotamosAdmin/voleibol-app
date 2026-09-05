import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Envía un email real (Gmail SMTP) si llega a ejecutarse — mockeamos el
// módulo entero para probar solo el control de acceso, sin credenciales
// SMTP ni envíos de verdad.
vi.mock('@/lib/notificarIncidencia')

import { POST } from '@/app/api/notificar-conflicto-resuelto/route'
import { notificarConflictoResuelto } from '@/lib/notificarIncidencia'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'

describe('POST /api/notificar-conflicto-resuelto', () => {
  beforeEach(() => {
    vi.mocked(notificarConflictoResuelto).mockReset()
    vi.mocked(notificarConflictoResuelto).mockResolvedValue({ ok: true })
  })

  it('cualquier usuario autenticado puede disparar el aviso (no hace falta ser admin)', async () => {
    const incidenciaId = randomUUID()

    const response = await peticionComo('entrenadorPrincipal', POST, {
      method: 'POST',
      body: { incidenciaId },
    })

    expect(response.status).toBe(200)
    expect(notificarConflictoResuelto).toHaveBeenCalledWith(incidenciaId)
  })

  it('sin sesión no se puede disparar el aviso', async () => {
    const response = await peticionSinSesion(POST, {
      method: 'POST',
      body: { incidenciaId: randomUUID() },
    })

    expect(response.status).toBe(401)
    expect(notificarConflictoResuelto).not.toHaveBeenCalled()
  })
})

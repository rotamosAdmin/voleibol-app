import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Esta ruta es admin-only, pero además dispara un email real (Gmail SMTP) si
// llega a ejecutarse. Sustituimos todo el módulo por un mock: así el test
// de control de acceso no depende de credenciales SMTP ni envía nada de
// verdad — solo comprobamos que, cuando el llamante es admin, la ruta invoca
// la función con los datos correctos.
vi.mock('@/lib/notificarIncidencia')

import { POST } from '@/app/api/notificar-cambio-entrenador-sesion/route'
import { notificarCambioEntrenadorSesion } from '@/lib/notificarIncidencia'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'

const DATOS_VALIDOS = {
  entrenadorAnteriorId: randomUUID(),
  entrenadorNuevoNombre: 'Entrenador Nuevo',
  equipoNombre: 'Equipo de prueba',
  pabellonNombre: 'Pabellón de prueba',
  canchaNombre: 'Pista 1',
  fechaHora: new Date().toISOString(),
}

describe('POST /api/notificar-cambio-entrenador-sesion', () => {
  beforeEach(() => {
    vi.mocked(notificarCambioEntrenadorSesion).mockReset()
    vi.mocked(notificarCambioEntrenadorSesion).mockResolvedValue({ ok: true })
  })

  it('un admin puede disparar el aviso — la ruta llama a notificarCambioEntrenadorSesion con los datos recibidos', async () => {
    const response = await peticionComo('admin', POST, { method: 'POST', body: DATOS_VALIDOS })

    expect(response.status).toBe(200)
    expect(notificarCambioEntrenadorSesion).toHaveBeenCalledWith({
      entrenadorAnteriorId: DATOS_VALIDOS.entrenadorAnteriorId,
      entrenadorNuevoNombre: DATOS_VALIDOS.entrenadorNuevoNombre,
      equipoNombre: DATOS_VALIDOS.equipoNombre,
      pabellonNombre: DATOS_VALIDOS.pabellonNombre,
      canchaNombre: DATOS_VALIDOS.canchaNombre,
      fechaHora: DATOS_VALIDOS.fechaHora,
    })
  })

  it('un entrenador (no admin) NO puede disparar el aviso, y no se llama a notificarCambioEntrenadorSesion', async () => {
    const response = await peticionComo('entrenadorPrincipal', POST, { method: 'POST', body: DATOS_VALIDOS })

    expect(response.status).toBe(403)
    expect(notificarCambioEntrenadorSesion).not.toHaveBeenCalled()
  })

  it('sin sesión no se puede disparar el aviso', async () => {
    const response = await peticionSinSesion(POST, { method: 'POST', body: DATOS_VALIDOS })

    expect(response.status).toBe(401)
    expect(notificarCambioEntrenadorSesion).not.toHaveBeenCalled()
  })
})

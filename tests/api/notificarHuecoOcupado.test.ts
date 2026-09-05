import { describe, it, expect, vi, beforeEach } from 'vitest'

// Envía un email real (Gmail SMTP) si llega a ejecutarse — mockeamos el
// módulo entero para probar solo el control de acceso, sin credenciales
// SMTP ni envíos de verdad.
vi.mock('@/lib/notificarIncidencia')

import { POST } from '@/app/api/notificar-hueco-ocupado/route'
import { notificarHuecoOcupado } from '@/lib/notificarIncidencia'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'

const DATOS_VALIDOS = {
  equipoNombre: 'Equipo de prueba',
  pabellonNombre: 'Pabellón de prueba',
  canchaNombre: 'Pista 1',
  fechaHora: new Date().toISOString(),
  duracionMinutos: 90,
  motivo: 'cancelado_por_error',
}

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('perfiles').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de prueba "${usuario}": ${error?.message}`)
  return data.id as string
}

describe('POST /api/notificar-hueco-ocupado', () => {
  beforeEach(() => {
    vi.mocked(notificarHuecoOcupado).mockReset()
    vi.mocked(notificarHuecoOcupado).mockResolvedValue({ ok: true })
  })

  it('cualquier usuario autenticado puede disparar el aviso, con su propio id como deshechoPorId', async () => {
    const principalId = await idDe('entrenadorPrincipal')

    const response = await peticionComo('entrenadorPrincipal', POST, { method: 'POST', body: DATOS_VALIDOS })

    expect(response.status).toBe(200)
    // deshechoPorId lo pone la ruta a partir de la sesión (user.id), no del
    // cuerpo de la petición — regresión: nadie puede suplantar a otro aquí.
    expect(notificarHuecoOcupado).toHaveBeenCalledWith({
      equipoNombre: DATOS_VALIDOS.equipoNombre,
      pabellonNombre: DATOS_VALIDOS.pabellonNombre,
      canchaNombre: DATOS_VALIDOS.canchaNombre,
      fechaHora: DATOS_VALIDOS.fechaHora,
      duracionMinutos: DATOS_VALIDOS.duracionMinutos,
      motivo: DATOS_VALIDOS.motivo,
      deshechoPorId: principalId,
    })
  })

  it('sin sesión no se puede disparar el aviso', async () => {
    const response = await peticionSinSesion(POST, { method: 'POST', body: DATOS_VALIDOS })

    expect(response.status).toBe(401)
    expect(notificarHuecoOcupado).not.toHaveBeenCalled()
  })
})

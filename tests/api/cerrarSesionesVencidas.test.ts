import { randomUUID } from 'node:crypto'
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest'
import { POST } from '@/app/api/cerrar-sesiones-vencidas/route'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

const SECRETO = 'secreto-de-prueba'

function peticion(cabeceraAuth: string | null) {
  const headers = new Headers()
  if (cabeceraAuth !== null) headers.set('authorization', cabeceraAuth)
  return new Request('http://localhost/api/cerrar-sesiones-vencidas', { method: 'POST', headers })
}

beforeEach(() => {
  process.env.CRON_SECRET = SECRETO
})

afterEach(() => {
  delete process.env.CRON_SECRET
})

describe('POST /api/cerrar-sesiones-vencidas', () => {
  it('rechaza la petición si falta la cabecera Authorization', async () => {
    const response = await POST(peticion(null))
    expect(response.status).toBe(401)
  })

  it('rechaza la petición si el secreto no coincide', async () => {
    const response = await POST(peticion('Bearer secreto-incorrecto'))
    expect(response.status).toBe(401)
  })

  it('rechaza la petición si CRON_SECRET no está configurado en el servidor', async () => {
    delete process.env.CRON_SECRET
    const response = await POST(peticion(`Bearer ${SECRETO}`))
    expect(response.status).toBe(401)
  })

  it('con el secreto correcto, cierra las sesiones vencidas y responde ok', async () => {
    const pabellonId = randomUUID()
    const canchaId = randomUUID()
    const equipoId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
    await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}` })
    limpieza.pabellon(pabellonId)
    limpieza.equipo(equipoId)

    // Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
    // duracion_minutos viven ahora en eventos, no en sesiones.
    const fechaHora = new Date(Date.now() - (90 + 75) * 60_000).toISOString()
    const { data: evento } = await admin
      .from('eventos')
      .insert({ tipo: 'entrenamiento', equipo_id: equipoId, cancha_id: canchaId, fecha_hora: fechaHora, duracion_minutos: 90 })
      .select('id')
      .single()
    const { data: sesion } = await admin
      .from('sesiones')
      .insert({ evento_id: evento!.id, estado: 'pendiente' })
      .select('id')
      .single()

    const response = await POST(peticion(`Bearer ${SECRETO}`))
    expect(response.status).toBe(200)
    const cuerpo = await response.json()
    expect(cuerpo.ok).toBe(true)
    expect(typeof cuerpo.cerradas).toBe('number')

    // No se afirma que "cerradas" incluya justo esta sesión: cerrarSesionesVencidas()
    // barre TODAS las sesiones vencidas del sistema, y tests/lib/cerrarSesionesVencidas.test.ts
    // también la invoca — si ambos ficheros corren en paralelo, una llamada
    // concurrente de ese otro fichero puede cerrar esta sesión antes que esta
    // misma petición. Lo que importa es el estado final, idempotente.
    const { data: sesionTrasCierre } = await admin.from('sesiones').select('estado').eq('id', sesion!.id).single()
    expect(sesionTrasCierre?.estado).toBe('finalizada')
  })
})

import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, vi } from 'vitest'

// Bugfix #887: los avisos de las incidencias de balones no salen por email en el test.
vi.mock('@/lib/notificarIncidencia', () => ({ notificarIncidencia: vi.fn().mockResolvedValue(undefined) }))

import { cerrarSesionesVencidas, COMENTARIO_CIERRE_AUTOMATICO } from '@/lib/cerrarSesionesVencidas'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  limpieza.pabellon(pabellonId)
  return canchaId
}

async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  if (error) throw error
  return limpieza.equipo(id)
}

// fechaFinHaceMinutos: minutos ya transcurridos desde que terminó la sesión
// (fecha_hora + duracion_minutos). Con duracion_minutos = 90, fecha_hora se
// sitúa 90 minutos antes de ese punto.
// Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
// duracion_minutos viven ahora en eventos, no en sesiones.
async function crearSesionDePrueba(datos: {
  equipoId: string
  canchaId: string
  estado: string
  fechaFinHaceMinutos: number
  columnasSesion?: Record<string, unknown>
}): Promise<string> {
  const finReal = new Date(Date.now() - datos.fechaFinHaceMinutos * 60_000)
  const fechaHora = new Date(finReal.getTime() - 90 * 60_000).toISOString()

  const { data: evento, error: errorEvento } = await admin
    .from('eventos')
    .insert({
      tipo: 'entrenamiento',
      equipo_id: datos.equipoId,
      cancha_id: datos.canchaId,
      fecha_hora: fechaHora,
      duracion_minutos: 90,
    })
    .select('id')
    .single()
  if (errorEvento || !evento) throw new Error(`No se pudo crear el evento de prueba: ${errorEvento?.message}`)

  const { data, error } = await admin
    .from('sesiones')
    .insert({
      evento_id: evento.id,
      estado: datos.estado,
      ...datos.columnasSesion,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la sesión de prueba: ${error?.message}`)
  return data.id as string
}

async function historialDeSesion(sesionId: string) {
  const { data } = await admin.from('historial_cierres_automaticos').select('comentario').eq('sesion_id', sesionId)
  return data ?? []
}

describe('cerrarSesionesVencidas', () => {
  // cerrarSesionesVencidas() barre TODAS las sesiones vencidas del sistema
  // (por diseño — en producción no está limitada a "las de este test"), así
  // que si este fichero corre en paralelo con tests/api/cerrarSesionesVencidas.test.ts
  // (única otra suite que también la invoca), la llamada de un fichero puede
  // cerrar la sesión de prueba del otro antes de que ese otro haga su propia
  // llamada. Por eso estas comprobaciones se apoyan en el ESTADO FINAL tras
  // llamar (idempotente, verdadero se cierre desde aquí o desde el otro
  // fichero) en vez de en qué invocación concreta devolvió el id.
  it('cierra una sesión pendiente cuyo plazo de 60 minutos ya se ha superado, y deja constancia en el histórico', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({ equipoId, canchaId, estado: 'pendiente', fechaFinHaceMinutos: 75 })

    await cerrarSesionesVencidas()

    const { data: sesion } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(sesion?.estado).toBe('finalizada')

    const historial = await historialDeSesion(sesionId)
    expect(historial).toHaveLength(1)
    expect(historial[0].comentario).toBe(COMENTARIO_CIERRE_AUTOMATICO)
  })

  it('cierra también una sesión en_curso vencida', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({ equipoId, canchaId, estado: 'en_curso', fechaFinHaceMinutos: 90 })

    await cerrarSesionesVencidas()

    const { data: sesion } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(sesion?.estado).toBe('finalizada')
  })

  it('no toca una sesión pendiente que todavía no ha superado el margen de 60 minutos', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({ equipoId, canchaId, estado: 'pendiente', fechaFinHaceMinutos: 30 })

    const cerradas = await cerrarSesionesVencidas()
    expect(cerradas).not.toContain(sesionId)

    const { data: sesion } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(sesion?.estado).toBe('pendiente')
    expect(await historialDeSesion(sesionId)).toHaveLength(0)
  })

  it('no toca una sesión cancelada, aunque su horario haya quedado muy atrás', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({ equipoId, canchaId, estado: 'cancelada', fechaFinHaceMinutos: 200 })

    await cerrarSesionesVencidas()

    const { data: sesion } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(sesion?.estado).toBe('cancelada')
    expect(await historialDeSesion(sesionId)).toHaveLength(0)
  })

  it('ejecutar el proceso dos veces no duplica el histórico ni vuelve a tocar una sesión ya cerrada', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({ equipoId, canchaId, estado: 'pendiente', fechaFinHaceMinutos: 75 })

    // Da igual si esta sesión concreta la cierra la primera llamada, la
    // segunda, o una llamada concurrente del otro fichero de test que
    // también invoca cerrarSesionesVencidas(): tras dos pasadas debe quedar
    // finalizada con exactamente una fila de histórico, nunca duplicada.
    await cerrarSesionesVencidas()
    await cerrarSesionesVencidas()

    const { data: sesion } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(sesion?.estado).toBe('finalizada')
    expect(await historialDeSesion(sesionId)).toHaveLength(1)
  })

  it('una sesión ya finalizada manualmente antes de la ejecución no genera fila de histórico', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const sesionId = await crearSesionDePrueba({ equipoId, canchaId, estado: 'finalizada', fechaFinHaceMinutos: 200 })

    await cerrarSesionesVencidas()

    expect(await historialDeSesion(sesionId)).toHaveLength(0)
  })

  // Bugfix #887: la incidencia de lo que faltaba al iniciar se abre al cerrar
  // el entrenamiento, también cuando lo cierra el sistema (necesita la
  // migración 1793600000000_887-incidencia-balones-cierre-automatico).
  describe('incidencia de los balones que faltaban al iniciar', () => {
    async function sesionContada(confirmado: boolean) {
      const { data: usuario } = await admin.from('usuarios').select('id').eq('email', 'principal@test.local').single()
      const canchaId = await crearCanchaDePrueba()
      const { error } = await admin.from('canchas_balones').insert({ cancha_id: canchaId, tipo_balon: 'v4000', cantidad: 10 })
      if (error) throw error
      const equipoId = await crearEquipoDePrueba()
      const sesionId = await crearSesionDePrueba({
        equipoId,
        canchaId,
        estado: 'en_curso',
        fechaFinHaceMinutos: 75,
        columnasSesion: {
          entrenador_asignado_id: usuario!.id,
          balones_recibidos: 8,
          balones_recibidos_confirmado: confirmado,
        },
      })
      return { sesionId, entrenadorId: usuario!.id as string }
    }

    it('si el entrenador contó menos de los debidos, la abre a su nombre', async () => {
      const { sesionId, entrenadorId } = await sesionContada(true)

      await cerrarSesionesVencidas()

      const { data } = await admin
        .from('incidencias')
        .select('origen_balones, balones_faltantes, estado, reportado_por')
        .eq('sesion_id', sesionId)
      expect(data).toEqual([{ origen_balones: 'inicio', balones_faltantes: 2, estado: 'abierta', reportado_por: entrenadorId }])
    })

    it('sin recuento del entrenador no abre nada', async () => {
      const { sesionId } = await sesionContada(false)

      await cerrarSesionesVencidas()

      const { data } = await admin.from('incidencias').select('id').eq('sesion_id', sesionId)
      expect(data).toEqual([])
    })
  })
})

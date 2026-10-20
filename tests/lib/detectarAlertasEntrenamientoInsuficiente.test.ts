import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { detectarAlertasEntrenamientoInsuficiente } from '@/lib/operaciones/detectarAlertasEntrenamientoInsuficiente'
import { actualizarEstadoOperacion } from '@/app/admin/operaciones/actions'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { construirFechaHora, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Issue #336 (Fase 4 del análisis #239, análisis #290): primera alerta
// autogenerada de "operaciones" — equipo con entrenamiento insuficiente en
// lo que va de semana. La ventana de comprobación es "de lunes a AYER" (no
// incluye hoy). `detectarAlertasEntrenamientoInsuficiente` recibe `hoy` como
// parámetro (igual que `obtenerSemanaEntrenamientos` recibe `inicioSemana`)
// precisamente para poder fijar aquí un miércoles arbitrario y no depender
// de qué día real sea al ejecutar la suite — en lunes la ventana está
// siempre vacía por diseño, y un test atado al reloj real fallaría 1 de
// cada 7 ejecuciones.
const HOY = '2026-09-23' // miércoles
const LUNES = '2026-09-21'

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
  await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  return limpieza.equipo(id)
}

// dia_semana = 1 (lunes de LUNES/HOY, dentro de la ventana [lunes, ayer]).
async function crearHorarioDePrueba(equipoId: string, canchaId: string): Promise<string> {
  const { data, error } = await admin
    .from('horarios_planificados')
    .insert({ equipo_id: equipoId, cancha_id: canchaId, dia_semana: 1, hora_inicio: '10:00', vigente_desde: '2020-01-01' })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el horario de prueba: ${error?.message}`)
  return data.id as string
}

async function detectar(): Promise<void> {
  await conTransaccionSistema((client) => detectarAlertasEntrenamientoInsuficiente(client, HOY))
}

async function alertasDelEquipo(equipoId: string): Promise<{ id: string; descripcion: string; area_responsable: string; creador_id: string | null }[]> {
  const { data } = await admin.from('operaciones').select('id, descripcion, area_responsable, creador_id').eq('equipo_id', equipoId).eq('tipo', 'alerta')
  for (const fila of data ?? []) limpieza.operacion(fila.id as string)
  return data ?? []
}

describe('detectarAlertasEntrenamientoInsuficiente', () => {
  it('un equipo sin ningún entrenamiento realizado esta semana recibe una alerta', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    await crearHorarioDePrueba(equipoId, canchaId)

    await detectar()

    const alertas = await alertasDelEquipo(equipoId)
    expect(alertas).toHaveLength(1)
    expect(alertas[0].descripcion).toContain('0 de 1 sesiones')
    expect(alertas[0].area_responsable).toBe('Dirección Técnica')
    expect(alertas[0].creador_id).toBeNull()
  })

  it('un equipo que ya entrenó lo planificado no recibe alerta', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    await crearHorarioDePrueba(equipoId, canchaId)

    await admin.from('eventos').insert({
      tipo: 'entrenamiento',
      equipo_id: equipoId,
      cancha_id: canchaId,
      fecha_hora: construirFechaHora(zona, LUNES, '10:00'),
      duracion_minutos: 90,
    })

    await detectar()

    const alertas = await alertasDelEquipo(equipoId)
    expect(alertas).toHaveLength(0)
  })

  it('recalcular dos veces en la misma semana no duplica la alerta', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    await crearHorarioDePrueba(equipoId, canchaId)

    await detectar()
    await detectar()

    const alertas = await alertasDelEquipo(equipoId)
    expect(alertas).toHaveLength(1)
  })

  it('dos horarios fusionados cuentan como un único entrenamiento esperado', async () => {
    const canchaAId = await crearCanchaDePrueba()
    const canchaBId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const horarioAId = await crearHorarioDePrueba(equipoId, canchaAId)
    const horarioBId = await crearHorarioDePrueba(equipoId, canchaBId)
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioBId }).eq('id', horarioAId)
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioAId }).eq('id', horarioBId)

    await detectar()

    const alertas = await alertasDelEquipo(equipoId)
    expect(alertas).toHaveLength(1)
    expect(alertas[0].descripcion).toContain('0 de 1 sesiones')
  })

  it('una ocurrencia ya cancelada administrativamente no cuenta como esperada', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId)
    const { error } = await admin
      .from('horarios_ocurrencias_canceladas')
      .insert({ horario_planificado_id: horarioId, fecha: LUNES, motivo: 'otros' })
    if (error) throw new Error(`No se pudo cancelar la ocurrencia de prueba: ${error.message}`)

    await detectar()

    const alertas = await alertasDelEquipo(equipoId)
    expect(alertas).toHaveLength(0)
  })

  it('una alerta se resuelve con actualizarEstadoOperacion, igual que tarea/solicitud', async () => {
    const { data, error } = await admin
      .from('operaciones')
      .insert({ tipo: 'alerta', area_responsable: 'Dirección Técnica', descripcion: 'Entrenamiento insuficiente esta semana: 0 de 1 sesiones' })
      .select('id')
      .single()
    if (error || !data) throw new Error(`No se pudo crear la alerta de prueba: ${error?.message}`)
    limpieza.operacion(data.id as string)

    const resultado = await accionComo('admin', () => actualizarEstadoOperacion(data.id as string, 'resuelta'))
    expect(resultado).toEqual({ ok: true })

    const { data: fila } = await admin.from('operaciones').select('estado, resuelta_en').eq('id', data.id).single()
    expect(fila?.estado).toBe('resuelta')
    expect(fila?.resuelta_en).toBeTruthy()
  })
})

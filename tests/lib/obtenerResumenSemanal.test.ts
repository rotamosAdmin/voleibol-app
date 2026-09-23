import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterEach } from 'vitest'
import { obtenerResumenSemanal } from '@/lib/resumen/obtenerResumenSemanal'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { construirFechaHora } from '@/lib/zonaHoraria'

// Semana histórica fija (lunes 2024-01-08 a domingo 2024-01-14), ajena a
// "esta semana" real: evita que el total semanal (sin filtro por equipo,
// club entero) compita con datos de otros ficheros que sí usan la semana
// actual, mismo problema de fondo que documenta `obtenerProximosPartidos.test.ts`.
// Sigue sin ser un aislamiento perfecto: en CI (base siempre nueva, pero
// con los ficheros de test corriendo en paralelo) otro fichero puede tener
// en vuelo, en el instante exacto de esta consulta, un horario/evento de
// prueba que también cae en esta semana (bugfix visto en la PR de la issue
// #383: los tests de entrenamiento puntual/partido fallaban en CI con un
// conteo mayor al esperado pese a pasar siempre en local). Por eso cada
// aserción de conteo de aquí en adelante compara un "antes"/"después"
// (delta), nunca un cero o total absoluto.
const INICIO_SEMANA_PRUEBA = '2024-01-08'
const LUNES = '2024-01-08'
const MIERCOLES = '2024-01-10'

const limpieza = registroDeLimpieza()
afterEach(() => limpieza.limpiar())

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data } = await admin.from('usuarios').select('id').eq('email', email).single()
  return data!.id as string
}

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
  limpieza.equipo(id)
  return id
}

describe('obtenerResumenSemanal', () => {
  it('sin usuarioId, no consulta nada y devuelve resumen null', async () => {
    const { resumen, error } = await obtenerResumenSemanal(undefined, INICIO_SEMANA_PRUEBA)
    expect(resumen).toBeNull()
    expect(error).toBeNull()
  })

  it('un entrenador (no admin) no puede consultarla', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const { resumen, error } = await obtenerResumenSemanal(idPrincipal, INICIO_SEMANA_PRUEBA)
    expect(resumen).toBeNull()
    expect(error).toBeTruthy()
  })

  // Delta contra una lectura "antes" (no cero absoluto): `horarios_planificados`
  // es recurrente e indefinido (`vigente_desde` pasado, sin `vigente_hasta`),
  // así que un horario de lunes creado por CUALQUIER otro fichero de test que
  // corra en paralelo también cae en este lunes histórico — a diferencia de
  // los eventos puntuales/partidos de abajo, que sí son de un día concreto y
  // no colisionan entre ficheros.
  it('un entrenamiento recurrente no cancelado del lunes cuenta en ese día y en el total semanal', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { resumen: antes } = await obtenerResumenSemanal(idAdmin, INICIO_SEMANA_PRUEBA)
    const baseLunes = antes!.dias.find((d) => d.fecha === LUNES)!.entrenamientos
    const baseTotal = antes!.totalEntrenamientos

    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: 1, // lunes
      hora_inicio: '10:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })

    const { resumen, error } = await obtenerResumenSemanal(idAdmin, INICIO_SEMANA_PRUEBA)

    expect(error).toBeNull()
    const lunes = resumen!.dias.find((d) => d.fecha === LUNES)
    expect(lunes).toMatchObject({ letra: 'L', diaNumero: '8', entrenamientos: baseLunes + 1 })
    expect(resumen!.totalEntrenamientos).toBe(baseTotal + 1)
  })

  it('un entrenamiento recurrente cancelado (sesión materializada) no cuenta', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { resumen: antes } = await obtenerResumenSemanal(idAdmin, INICIO_SEMANA_PRUEBA)
    const baseLunes = antes!.dias.find((d) => d.fecha === LUNES)!.entrenamientos
    const baseTotal = antes!.totalEntrenamientos

    const { data: horario } = await admin
      .from('horarios_planificados')
      .insert({
        equipo_id: equipoId,
        cancha_id: canchaId,
        dia_semana: 1,
        hora_inicio: '10:00',
        duracion_minutos: 90,
        vigente_desde: '2020-01-01',
      })
      .select('id')
      .single()
    const { data: evento } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        horario_planificado_id: horario!.id,
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(LUNES, '10:00'),
        duracion_minutos: 90,
        estado: 'cancelado',
        motivo_cancelacion: 'otros',
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: evento!.id, estado: 'cancelada' })

    const { resumen, error } = await obtenerResumenSemanal(idAdmin, INICIO_SEMANA_PRUEBA)

    expect(error).toBeNull()
    const lunes = resumen!.dias.find((d) => d.fecha === LUNES)
    expect(lunes?.entrenamientos).toBe(baseLunes)
    expect(resumen!.totalEntrenamientos).toBe(baseTotal)
  })

  it('un entrenamiento puntual no cancelado del miércoles cuenta en ese día', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { resumen: antes } = await obtenerResumenSemanal(idAdmin, INICIO_SEMANA_PRUEBA)
    const baseMiercoles = antes!.dias.find((d) => d.fecha === MIERCOLES)!.entrenamientos
    const baseTotal = antes!.totalEntrenamientos

    const { data: evento } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(MIERCOLES, '18:00'),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: evento!.id, estado: 'pendiente' })

    const { resumen, error } = await obtenerResumenSemanal(idAdmin, INICIO_SEMANA_PRUEBA)

    expect(error).toBeNull()
    const miercoles = resumen!.dias.find((d) => d.fecha === MIERCOLES)
    expect(miercoles).toMatchObject({ letra: 'X', entrenamientos: baseMiercoles + 1 })
    expect(resumen!.totalEntrenamientos).toBe(baseTotal + 1)
  })

  it('un entrenamiento puntual cancelado no cuenta', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { resumen: antes } = await obtenerResumenSemanal(idAdmin, INICIO_SEMANA_PRUEBA)
    const baseTotal = antes!.totalEntrenamientos

    const { data: evento } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(MIERCOLES, '18:00'),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: evento!.id, estado: 'cancelada' })

    const { resumen, error } = await obtenerResumenSemanal(idAdmin, INICIO_SEMANA_PRUEBA)

    expect(error).toBeNull()
    expect(resumen!.totalEntrenamientos).toBe(baseTotal)
  })

  it('cuenta los partidos no cancelados de toda la semana, excluyendo los cancelados', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { resumen: antes } = await obtenerResumenSemanal(idAdmin, INICIO_SEMANA_PRUEBA)
    const baseTotalPartidos = antes!.totalPartidos

    const { data: eventoOk } = await admin
      .from('eventos')
      .insert({
        tipo: 'partido',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(LUNES, '18:00'),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('partidos').insert({ evento_id: eventoOk!.id, es_local: true, rival: 'Rival A', estado: 'confirmado' })

    const { data: eventoCancelado } = await admin
      .from('eventos')
      .insert({
        tipo: 'partido',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(MIERCOLES, '18:00'),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin
      .from('partidos')
      .insert({ evento_id: eventoCancelado!.id, es_local: true, rival: 'Rival B', estado: 'cancelado' })

    const { resumen, error } = await obtenerResumenSemanal(idAdmin, INICIO_SEMANA_PRUEBA)

    expect(error).toBeNull()
    expect(resumen!.totalPartidos).toBe(baseTotalPartidos + 1)
  })

  it('con una semana histórica ningún día se marca como hoy', async () => {
    const idAdmin = await idPerfilPorEmail('admin@test.local')

    const { resumen } = await obtenerResumenSemanal(idAdmin, INICIO_SEMANA_PRUEBA)

    expect(resumen!.dias.every((d) => !d.esHoy)).toBe(true)
    expect(resumen!.dias).toHaveLength(7)
    expect(resumen!.inicioSemana).toBe('2024-01-08')
    expect(resumen!.finSemana).toBe('2024-01-14')
  })
})

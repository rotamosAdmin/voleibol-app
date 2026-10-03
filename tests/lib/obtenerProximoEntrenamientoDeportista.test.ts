import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { obtenerProximoEntrenamientoDeportista } from '@/lib/deportista/obtenerProximoEntrenamientoDeportista'
import { admin, crearPerfilDePrueba, personaIdDe, idDeUsuarioDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias, horaAhoraEnZonaClub } from '@/lib/zonaHoraria'

// Feature #583 (RLS real): las lecturas corren en nombre de un usuario del club.
let usuarioPruebaId: string
beforeAll(async () => {
  usuarioPruebaId = await idDeUsuarioDePrueba('entrenadorPrincipal')
})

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
  await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  limpieza.equipo(id)
  return id
}

function diaSemanaDe(fechaISO: string): number {
  return new Date(`${fechaISO}T12:00:00`).getDay()
}

/**
 * Fecha (hoy) + hora futura segura (zona del club) para materializar un
 * entrenamiento de HOY realmente futuro — la propia función bajo prueba
 * documenta que un recurrente solo se materializa "ese mismo día", así que
 * el test necesita que siga siendo hoy, no mañana.
 *
 * Bugfix #471, dos problemas encadenados al construir esto como "ahora + 1h":
 * 1) Tomar solo el `HH:MM` de "ahora + 1h" y asumir que sigue siendo hoy es
 *    incorrecto si el test corre entre ~23:00 y 00:00 en Madrid: "+1h" cruza
 *    la medianoche y ese `HH:MM` reinterpretado sobre la fecha de hoy cae en
 *    el pasado (esta madrugada), no en el futuro.
 * 2) Aunque se calcule bien el día, la sesión de Postgres corre en UTC
 *    (`pool.ts`) y `fecha_hora` se devuelve como texto en esa zona —
 *    `entradasRecurrentesDelDia`/`sesionesPorOcurrencia`
 *    (`lib/calendario/construirSemanaCuadrante.ts`) emparejan la sesión
 *    materializada con su ocurrencia recortando ese texto a
 *    `fecha_hora.slice(0, 10)` tal cual, sin volver a la zona del club. Entre
 *    las 00:00 y las 02:00 en Madrid (CEST) la fecha en Madrid y la fecha en
 *    UTC de un mismo instante ya no coinciden, así que ese recorte devuelve
 *    el día equivocado y la sesión no se empareja (`eventoId` sale `null`) —
 *    un bug real, aunque de impacto mínimo (solo entrenamientos entre
 *    00:00-02:00), y aparte del alcance de esta issue: no se toca aquí.
 *
 * Para no depender de esa zona horaria peligrosa, el test evita construir un
 * horario ahí: usa "ahora + 1h" solo si cae hoy y después de las 02:00;
 * si no, usa un horario fijo y seguro dentro de hoy (23:59).
 */
function fechaYHoraFuturaDeHoySegura(): { fechaISO: string; horaHHMM: string } {
  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const candidata = new Date(Date.now() + 60 * 60 * 1000)
  const { fechaISO: fechaCandidata } = fechaHoyEnZonaClub(candidata)
  const horaCandidata = horaAhoraEnZonaClub(candidata)
  const candidataSegura = fechaCandidata === hoy && Number(horaCandidata.slice(0, 2)) >= 2

  return { fechaISO: hoy, horaHHMM: candidataSegura ? horaCandidata : '23:59' }
}

async function crearDeportistaDePrueba(equipoId: string): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`deportista-${randomUUID()}@test.local`, { rol: 'deportista' })
  limpieza.usuario(usuarioId)
  const { data: usuario } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  await admin.from('equipo_deportistas').insert({ persona_id: usuario!.persona_id, equipo_id: equipoId })
  return usuarioId
}

describe('obtenerProximoEntrenamientoDeportista', () => {
  it('sin equipoIds, devuelve null sin consultar', async () => {
    expect(await obtenerProximoEntrenamientoDeportista([], usuarioPruebaId)).toBeNull()
  })

  it('sin ningún horario ni puntual en la ventana, devuelve null', async () => {
    const equipoId = await crearEquipoDePrueba()
    expect(await obtenerProximoEntrenamientoDeportista([equipoId], usuarioPruebaId)).toBeNull()
  })

  it('encuentra el próximo horario recurrente (mañana)', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    const manana = sumarDias(hoy, 1)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: diaSemanaDe(manana),
      hora_inicio: '10:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })

    const proximo = await obtenerProximoEntrenamientoDeportista([equipoId], usuarioPruebaId)

    expect(proximo).toMatchObject({ fecha: manana, horaInicio: '10:00', equipoId, esPuntual: false })
    expect(proximo!.canchaNombre).toBeTruthy()
    // Issue #458: una ocurrencia futura de un horario recurrente no tiene
    // `eventos` propio hasta que el entrenador visita su Inicio ese día.
    expect(proximo!.eventoId).toBeNull()
  })

  it('un horario recurrente ya materializado sí devuelve eventoId', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: fecha, horaHHMM: horaFutura } = fechaYHoraFuturaDeHoySegura()
    const { data: horario } = await admin
      .from('horarios_planificados')
      .insert({
        equipo_id: equipoId,
        cancha_id: canchaId,
        dia_semana: diaSemanaDe(fecha),
        hora_inicio: horaFutura,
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
        fecha_hora: construirFechaHora(fecha, horaFutura),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: evento!.id, estado: 'pendiente' })

    const proximo = await obtenerProximoEntrenamientoDeportista([equipoId], usuarioPruebaId)

    expect(proximo).toMatchObject({ fecha, equipoId, esPuntual: false, eventoId: evento!.id })
    expect(proximo!.respuestaActual).toBeNull()
  })

  it('issue #437: si el deportista ya respondió, devuelve esa respuesta', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const usuarioId = await crearDeportistaDePrueba(equipoId)
    const { fechaISO: fecha, horaHHMM: horaFutura } = fechaYHoraFuturaDeHoySegura()
    const { data: horario } = await admin
      .from('horarios_planificados')
      .insert({
        equipo_id: equipoId,
        cancha_id: canchaId,
        dia_semana: diaSemanaDe(fecha),
        hora_inicio: horaFutura,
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
        fecha_hora: construirFechaHora(fecha, horaFutura),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: evento!.id, estado: 'pendiente' })
    await admin
      .from('asistencias_evento')
      .insert({ evento_id: evento!.id, deportista_id: await personaIdDe(usuarioId), estado: 'confirmado', motivo: null, respondido_en: new Date().toISOString() })

    const proximo = await obtenerProximoEntrenamientoDeportista([equipoId], usuarioId)

    expect(proximo!.respuestaActual).toEqual({ estado: 'confirmado', motivo: null })
  })

  it('salta una ocurrencia cancelada y encuentra la siguiente semana', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    const manana = sumarDias(hoy, 1)
    const semanaSiguiente = sumarDias(manana, 7)
    const { data: horario } = await admin
      .from('horarios_planificados')
      .insert({
        equipo_id: equipoId,
        cancha_id: canchaId,
        dia_semana: diaSemanaDe(manana),
        hora_inicio: '10:00',
        duracion_minutos: 90,
        vigente_desde: '2020-01-01',
      })
      .select('id')
      .single()
    await admin.from('horarios_ocurrencias_canceladas').insert({
      horario_planificado_id: horario!.id,
      fecha: manana,
      motivo: 'otros',
    })

    const proximo = await obtenerProximoEntrenamientoDeportista([equipoId], usuarioPruebaId)

    expect(proximo?.fecha).toBe(semanaSiguiente)
  })

  it('un entrenamiento puntual más cercano que el recurrente gana', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    // Día del recurrente deliberadamente distinto del de hoy/pasado mañana
    // (+4 no es múltiplo de 7 ni coincide con +2): si compartiera día de la
    // semana con "hoy" o con el puntual, la proyección semanal del horario
    // caería antes de tiempo y falsearía la comparación de esta prueba.
    const diaLejano = sumarDias(hoy, 4)
    const pasadoManana = sumarDias(hoy, 2)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: diaSemanaDe(diaLejano),
      hora_inicio: '10:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })
    const { data: eventoPuntual } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(pasadoManana, '09:00'),
        duracion_minutos: 60,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: eventoPuntual!.id, estado: 'pendiente' })

    const proximo = await obtenerProximoEntrenamientoDeportista([equipoId], usuarioPruebaId)

    expect(proximo).toMatchObject({ fecha: pasadoManana, esPuntual: true, equipoId, eventoId: eventoPuntual!.id })
  })

  it('un entrenamiento puntual cancelado no se devuelve', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    const pasadoManana = sumarDias(hoy, 2)
    const { data: eventoPuntual } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: construirFechaHora(pasadoManana, '09:00'),
        duracion_minutos: 60,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: eventoPuntual!.id, estado: 'cancelada' })

    expect(await obtenerProximoEntrenamientoDeportista([equipoId], usuarioPruebaId)).toBeNull()
  })

  it('un horario de otro equipo no aparece', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoPropio = await crearEquipoDePrueba()
    const equipoAjeno = await crearEquipoDePrueba()
    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    const manana = sumarDias(hoy, 1)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoAjeno,
      cancha_id: canchaId,
      dia_semana: diaSemanaDe(manana),
      hora_inicio: '10:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })

    expect(await obtenerProximoEntrenamientoDeportista([equipoPropio], usuarioPruebaId)).toBeNull()
  })
})

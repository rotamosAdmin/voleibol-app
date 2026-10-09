import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { registrarRespuestaAsistenciaDeportista } from '@/lib/deportista/registrarRespuestaAsistenciaDeportista'
import { admin, crearPerfilDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { registroDeLimpieza, borrarFamiliaDePrueba } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  limpieza.equipo(id)
  return id
}

async function crearEventoDePrueba(equipoId: string): Promise<string> {
  const { data, error } = await admin
    .from('eventos')
    .insert({ tipo: 'entrenamiento', equipo_id: equipoId, fecha_hora: new Date().toISOString() })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el evento de prueba: ${error?.message}`)
  return data.id as string
}

async function crearDeportistaDePrueba(equipoId: string, opciones: { fechaBaja?: string } = {}): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`deportista-${randomUUID()}@test.local`, { rol: 'deportista' })
  limpieza.usuario(usuarioId)
  const { data: usuario } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  const { error } = await admin.from('equipo_deportistas').insert({
    persona_id: usuario!.persona_id,
    equipo_id: equipoId,
    // `equipo_deportistas_fechas_check` exige fecha_baja >= fecha_alta — fijar
    // ambas en el pasado (en vez de solo fecha_baja) para simular una baja
    // ya cerrada sin violar la constraint (fecha_alta por defecto es hoy).
    fecha_alta: opciones.fechaBaja ? '2019-01-01' : undefined,
    fecha_baja: opciones.fechaBaja ?? null,
  })
  if (error) throw new Error(`No se pudo dar de alta al deportista de prueba: ${error.message}`)
  return usuarioId
}

describe('registrarRespuestaAsistenciaDeportista', () => {
  it('registra una respuesta nueva', async () => {
    const equipoId = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoId)
    const usuarioId = await crearDeportistaDePrueba(equipoId)

    const resultado = await registrarRespuestaAsistenciaDeportista(usuarioId, { eventoId }, 'confirmado')

    expect(resultado.ok).toBe(true)
    if (resultado.ok) {
      expect(resultado.respuesta.estado).toBe('confirmado')
      expect(resultado.respuesta.eventoId).toBe(eventoId)
    }
  })

  it('una segunda llamada actualiza la respuesta existente en vez de duplicarla', async () => {
    const equipoId = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoId)
    const usuarioId = await crearDeportistaDePrueba(equipoId)

    await registrarRespuestaAsistenciaDeportista(usuarioId, { eventoId }, 'confirmado')
    const segunda = await registrarRespuestaAsistenciaDeportista(usuarioId, { eventoId }, 'rechazado', 'Lesión')

    expect(segunda.ok).toBe(true)
    if (segunda.ok) {
      expect(segunda.respuesta.estado).toBe('rechazado')
      expect(segunda.respuesta.motivo).toBe('Lesión')
    }

    const { data: filas } = await admin
      .from('asistencias_evento')
      .select('id, respondido_por')
      .eq('evento_id', eventoId)
      .eq('deportista_id', await personaIdDe(usuarioId))
    expect(filas).toHaveLength(1)
    expect(filas![0].respondido_por).toBe(usuarioId)
  })

  it('rechaza si el deportista no pertenece al equipo del evento', async () => {
    const equipoDelEvento = await crearEquipoDePrueba()
    const otroEquipo = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoDelEvento)
    const usuarioId = await crearDeportistaDePrueba(otroEquipo)

    const resultado = await registrarRespuestaAsistenciaDeportista(usuarioId, { eventoId }, 'confirmado')

    expect(resultado.ok).toBe(false)
  })

  it('rechaza si la alta del deportista en el equipo ya está de baja', async () => {
    const equipoId = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoId)
    const usuarioId = await crearDeportistaDePrueba(equipoId, { fechaBaja: '2020-01-01' })

    const resultado = await registrarRespuestaAsistenciaDeportista(usuarioId, { eventoId }, 'confirmado')

    expect(resultado.ok).toBe(false)
  })
})

describe('registrarRespuestaAsistenciaDeportista — fallback horarioPlanificadoId+fecha (issue #540)', () => {
  async function crearCanchaDePrueba(): Promise<string> {
    const pabellonId = randomUUID()
    const canchaId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
    limpieza.pabellon(pabellonId)
    return canchaId
  }

  async function crearEntrenadorDePrueba(): Promise<string> {
    const usuarioId = await crearPerfilDePrueba(`entrenador-540-${randomUUID()}@test.local`)
    limpieza.usuario(usuarioId)
    return usuarioId
  }

  // Fecha futura dentro de la ventana de 6 semanas, con el mismo día de la
  // semana que hoy (para que dia_semana del horario de prueba coincida).
  function fechaFuturaMismoDiaSemana(): string {
    const fecha = new Date()
    fecha.setDate(fecha.getDate() + 14)
    return fecha.toISOString().slice(0, 10)
  }

  async function crearHorarioDePrueba(datos: { equipoId: string; canchaId: string; entrenadorHabitualId: string; fecha: string }): Promise<string> {
    const diaSemana = new Date(`${datos.fecha}T12:00:00`).getDay()
    const { data, error } = await admin
      .from('horarios_planificados')
      .insert({
        equipo_id: datos.equipoId,
        cancha_id: datos.canchaId,
        entrenador_habitual_id: datos.entrenadorHabitualId,
        dia_semana: diaSemana,
        hora_inicio: '17:00',
        duracion_minutos: 90,
        vigente_desde: '2020-01-01',
      })
      .select('id')
      .single()
    if (error || !data) throw new Error(`No se pudo crear el horario de prueba: ${error?.message}`)
    return data.id as string
  }

  it('materializa la ocurrencia y registra la respuesta', async () => {
    const fecha = fechaFuturaMismoDiaSemana()
    const canchaId = await crearCanchaDePrueba()
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId, entrenadorHabitualId: entrenadorId, fecha })
    const usuarioId = await crearDeportistaDePrueba(equipoId)

    const resultado = await registrarRespuestaAsistenciaDeportista(usuarioId, { horarioPlanificadoId: horarioId, fecha }, 'confirmado')

    expect(resultado.ok).toBe(true)
    if (resultado.ok) {
      expect(resultado.respuesta.estado).toBe('confirmado')
    }

    const { data: evento } = await admin.from('eventos').select('id').eq('horario_planificado_id', horarioId).maybeSingle()
    expect(evento).toBeTruthy()
  })

  it('una segunda llamada no duplica el evento ni la sesión materializados', async () => {
    const fecha = fechaFuturaMismoDiaSemana()
    const canchaId = await crearCanchaDePrueba()
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId, entrenadorHabitualId: entrenadorId, fecha })
    const usuarioId = await crearDeportistaDePrueba(equipoId)

    await registrarRespuestaAsistenciaDeportista(usuarioId, { horarioPlanificadoId: horarioId, fecha }, 'confirmado')
    await registrarRespuestaAsistenciaDeportista(usuarioId, { horarioPlanificadoId: horarioId, fecha }, 'rechazado', 'Lesión')

    const { data: eventos } = await admin.from('eventos').select('id').eq('horario_planificado_id', horarioId)
    expect(eventos).toHaveLength(1)

    const { data: asistencias } = await admin.from('asistencias_evento').select('id, estado').eq('evento_id', eventos![0].id)
    expect(asistencias).toHaveLength(1)
    expect(asistencias![0].estado).toBe('rechazado')
  })

  it('rechaza sin materializar si el deportista no pertenece al equipo del horario', async () => {
    const fecha = fechaFuturaMismoDiaSemana()
    const canchaId = await crearCanchaDePrueba()
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoDelHorario = await crearEquipoDePrueba()
    const otroEquipo = await crearEquipoDePrueba()
    const horarioId = await crearHorarioDePrueba({ equipoId: equipoDelHorario, canchaId, entrenadorHabitualId: entrenadorId, fecha })
    const usuarioId = await crearDeportistaDePrueba(otroEquipo)

    const resultado = await registrarRespuestaAsistenciaDeportista(usuarioId, { horarioPlanificadoId: horarioId, fecha }, 'confirmado')

    expect(resultado.ok).toBe(false)
    const { data: evento } = await admin.from('eventos').select('id').eq('horario_planificado_id', horarioId).maybeSingle()
    expect(evento).toBeNull()
  })

  it('rechaza si la ocurrencia ya tiene una cancelación pendiente, y la materializa como cancelada', async () => {
    const fecha = fechaFuturaMismoDiaSemana()
    const canchaId = await crearCanchaDePrueba()
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId, entrenadorHabitualId: entrenadorId, fecha })
    const usuarioId = await crearDeportistaDePrueba(equipoId)

    await admin.from('horarios_ocurrencias_canceladas').insert({ horario_planificado_id: horarioId, fecha, motivo: 'problema_pabellon' })

    const resultado = await registrarRespuestaAsistenciaDeportista(usuarioId, { horarioPlanificadoId: horarioId, fecha }, 'confirmado')

    expect(resultado.ok).toBe(false)
    const { data: evento } = await admin
      .from('eventos')
      .select('estado')
      .eq('horario_planificado_id', horarioId)
      .maybeSingle()
    expect(evento?.estado).toBe('cancelado')
  })

  it('rechaza sin materializar si la fecha no está en vigencia del horario', async () => {
    const fecha = fechaFuturaMismoDiaSemana()
    const canchaId = await crearCanchaDePrueba()
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId, entrenadorHabitualId: entrenadorId, fecha })
    const usuarioId = await crearDeportistaDePrueba(equipoId)
    // Fuerza vigente_hasta a una fecha ya pasada, para que `fecha` quede
    // fuera de vigencia.
    await admin.from('horarios_planificados').update({ vigente_hasta: '2020-01-02' }).eq('id', horarioId)

    const resultado = await registrarRespuestaAsistenciaDeportista(usuarioId, { horarioPlanificadoId: horarioId, fecha }, 'confirmado')

    expect(resultado.ok).toBe(false)
    const { data: evento } = await admin.from('eventos').select('id').eq('horario_planificado_id', horarioId).maybeSingle()
    expect(evento).toBeNull()
  })
})

describe('registrarRespuestaAsistenciaDeportista — el tutor responde por un hijo (feature #580)', () => {
  const familias: string[] = []
  afterAll(async () => {
    for (const id of familias) await borrarFamiliaDePrueba(id)
  })

  async function crearTutorConFamilia(): Promise<{ usuarioId: string; familiaId: string }> {
    const usuarioId = await crearPerfilDePrueba(`tutor-580-${randomUUID()}@test.local`, { rol: 'tutor' })
    limpieza.usuario(usuarioId)
    const { data: familia, error } = await admin.from('familias').insert({}).select('id').single()
    if (error || !familia) throw new Error(`No se pudo crear la familia de prueba: ${error?.message}`)
    familias.push(familia.id)
    await admin
      .from('familia_tutores')
      .insert({ familia_id: familia.id, persona_id: await personaIdDe(usuarioId), es_contacto_principal: true })
    return { usuarioId, familiaId: familia.id as string }
  }

  // Deportista menor de 14, sin cuenta (feature #579): solo una persona.
  async function crearHijoSinCuenta(equipoId: string, familiaId: string | null): Promise<string> {
    const { data: persona, error } = await admin
      .from('personas')
      .insert({ primer_apellido: '', nombre_pila: `Hijo de prueba ${randomUUID()}`, fecha_nacimiento: '2016-05-01' })
      .select('id')
      .single()
    if (error || !persona) throw new Error(`No se pudo crear la persona de prueba: ${error?.message}`)
    limpieza.persona(persona.id)
    await admin.from('persona_roles').insert({ persona_id: persona.id, rol: 'deportista' })
    await admin.from('equipo_deportistas').insert({ persona_id: persona.id, equipo_id: equipoId })
    if (familiaId) await admin.from('familiares_deportista').insert({ familia_id: familiaId, persona_deportista_id: persona.id })
    return persona.id as string
  }

  it('responde por un hijo sin cuenta y guarda al tutor en respondido_por', async () => {
    const equipoId = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoId)
    const { usuarioId: tutorId, familiaId } = await crearTutorConFamilia()
    const hijoId = await crearHijoSinCuenta(equipoId, familiaId)

    const resultado = await registrarRespuestaAsistenciaDeportista(tutorId, { eventoId }, 'rechazado', 'Médico', hijoId)

    expect(resultado.ok).toBe(true)
    const { data: filas } = await admin
      .from('asistencias_evento')
      .select('deportista_id, estado, respondido_por')
      .eq('evento_id', eventoId)
    expect(filas).toEqual([{ deportista_id: hijoId, estado: 'rechazado', respondido_por: tutorId }])
  })

  it('responde por un hijo de 14 o más con cuenta propia, que sigue pudiendo responder él mismo', async () => {
    const equipoId = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoId)
    const { usuarioId: tutorId, familiaId } = await crearTutorConFamilia()
    const hijoUsuarioId = await crearDeportistaDePrueba(equipoId)
    const hijoId = await personaIdDe(hijoUsuarioId)
    await admin.from('familiares_deportista').insert({ familia_id: familiaId, persona_deportista_id: hijoId })

    const delTutor = await registrarRespuestaAsistenciaDeportista(tutorId, { eventoId }, 'confirmado', null, hijoId)
    expect(delTutor.ok).toBe(true)

    const delHijo = await registrarRespuestaAsistenciaDeportista(hijoUsuarioId, { eventoId }, 'rechazado')
    expect(delHijo.ok).toBe(true)

    const { data: filas } = await admin.from('asistencias_evento').select('estado, respondido_por').eq('evento_id', eventoId)
    expect(filas).toEqual([{ estado: 'rechazado', respondido_por: hijoUsuarioId }])
  })

  it('rechaza responder por un deportista que no es de su familia', async () => {
    const equipoId = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoId)
    const { usuarioId: tutorId } = await crearTutorConFamilia()
    const ajenoId = await crearHijoSinCuenta(equipoId, null)

    const resultado = await registrarRespuestaAsistenciaDeportista(tutorId, { eventoId }, 'confirmado', null, ajenoId)

    expect(resultado.ok).toBe(false)
    const { data: filas } = await admin.from('asistencias_evento').select('id').eq('evento_id', eventoId)
    expect(filas).toHaveLength(0)
  })

  it('rechaza si el hijo no pertenece al equipo del evento', async () => {
    const equipoDelHijo = await crearEquipoDePrueba()
    const otroEquipo = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(otroEquipo)
    const { usuarioId: tutorId, familiaId } = await crearTutorConFamilia()
    const hijoId = await crearHijoSinCuenta(equipoDelHijo, familiaId)

    const resultado = await registrarRespuestaAsistenciaDeportista(tutorId, { eventoId }, 'confirmado', null, hijoId)

    expect(resultado.ok).toBe(false)
  })
})

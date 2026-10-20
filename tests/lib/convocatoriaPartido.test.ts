import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { guardarConvocatoriaPartido, obtenerConvocatoriaPartidoEntrenador } from '@/lib/entrenador/convocatoriaPartido'
import { registrarRespuestaAsistenciaDeportista } from '@/lib/deportista/registrarRespuestaAsistenciaDeportista'
import { obtenerProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import { obtenerCalendarioPartidosDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { obtenerMiSemanaDeportista, lunesDeLaSemana } from '@/lib/deportista/obtenerMiSemanaDeportista'
import { obtenerAsistenciaEventoEntrenador } from '@/lib/entrenador/obtenerAsistenciaEventoEntrenador'
import { obtenerResumenAsistenciaEntrenador } from '@/lib/entrenador/obtenerResumenAsistenciaEntrenador'
import { obtenerDatosExportablesPersona } from '@/lib/compliance/exportarDatosPersona'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// Feature #546: convocatoria de partido.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEntrenadorDePrueba(): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`entrenador-${randomUUID()}@test.local`, { rol: 'entrenador' })
  return limpieza.usuario(usuarioId)
}

async function crearEquipoDePrueba(opciones: { entrenadorPrincipalId?: string; entrenadorSecundarioId?: string } = {}): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({
    id,
    nombre: `Equipo de prueba ${id}`,
    entrenador_principal_id: opciones.entrenadorPrincipalId ?? null,
    entrenador_secundario_id: opciones.entrenadorSecundarioId ?? null,
  })
  return limpieza.equipo(id)
}

function mananaALas(hora: string): string {
  const { fechaISO } = fechaHoyEnZonaClub(zona)
  return construirFechaHora(zona, sumarDias(fechaISO, 1), hora)
}

async function crearPartidoDePrueba(
  equipoId: string,
  opciones: { fechaHoraISO?: string; estado?: string } = {}
): Promise<{ partidoId: string; eventoId: string }> {
  const { data: evento, error } = await admin
    .from('eventos')
    .insert({ tipo: 'partido', equipo_id: equipoId, fecha_hora: opciones.fechaHoraISO ?? mananaALas('18:00'), duracion_minutos: 90 })
    .select('id')
    .single()
  if (error || !evento) throw new Error(`No se pudo crear el evento de prueba: ${error?.message}`)
  const { data: partido, error: errorPartido } = await admin
    .from('partidos')
    .insert({ evento_id: evento.id, es_local: true, rival: `Rival ${randomUUID()}`, estado: opciones.estado ?? 'confirmado' })
    .select('id')
    .single()
  if (errorPartido || !partido) throw new Error(`No se pudo crear el partido de prueba: ${errorPartido?.message}`)
  return { partidoId: partido.id as string, eventoId: evento.id as string }
}

async function darDeAltaDeportistaDePrueba(equipoId: string): Promise<{ usuarioId: string; personaId: string }> {
  const usuarioId = await crearPerfilDePrueba(`deportista-${randomUUID()}@test.local`, { rol: 'deportista' })
  limpieza.usuario(usuarioId)
  const { data: usuario } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  const { error } = await admin.from('equipo_deportistas').insert({ persona_id: usuario!.persona_id, equipo_id: equipoId })
  if (error) throw new Error(`No se pudo dar de alta al deportista de prueba: ${error.message}`)
  return { usuarioId, personaId: usuario!.persona_id as string }
}

/** Equipo con entrenador principal, un partido mañana y tres deportistas. */
async function escenario() {
  const entrenadorId = await crearEntrenadorDePrueba()
  const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
  const { partidoId, eventoId } = await crearPartidoDePrueba(equipoId)
  const ana = await darDeAltaDeportistaDePrueba(equipoId)
  const bea = await darDeAltaDeportistaDePrueba(equipoId)
  const carla = await darDeAltaDeportistaDePrueba(equipoId)
  return { entrenadorId, equipoId, partidoId, eventoId, ana, bea, carla }
}

describe('obtenerConvocatoriaPartidoEntrenador', () => {
  it('sin convocatoria, salen marcadas solo las que ya confirmaron, con su respuesta', async () => {
    const { entrenadorId, partidoId, eventoId, ana, bea, carla } = await escenario()
    await registrarRespuestaAsistenciaDeportista(ana.usuarioId, { eventoId }, 'confirmado')
    await registrarRespuestaAsistenciaDeportista(bea.usuarioId, { eventoId }, 'rechazado', 'Viaje')

    const convocatoria = await obtenerConvocatoriaPartidoEntrenador(entrenadorId, partidoId)

    expect(convocatoria?.generada).toBe(false)
    const porPersona = new Map(convocatoria!.deportistas.map((d) => [d.personaId, d]))
    expect(porPersona.get(ana.personaId)).toMatchObject({ convocada: true, respuesta: 'confirmado' })
    expect(porPersona.get(bea.personaId)).toMatchObject({ convocada: false, respuesta: 'rechazado' })
    expect(porPersona.get(carla.personaId)).toMatchObject({ convocada: false, respuesta: null })
  })

  it('con convocatoria, salen marcadas las convocadas', async () => {
    const { entrenadorId, partidoId, bea, carla } = await escenario()
    await guardarConvocatoriaPartido(entrenadorId, partidoId, [bea.personaId])

    const convocatoria = await obtenerConvocatoriaPartidoEntrenador(entrenadorId, partidoId)

    expect(convocatoria?.generada).toBe(true)
    const porPersona = new Map(convocatoria!.deportistas.map((d) => [d.personaId, d]))
    expect(porPersona.get(bea.personaId)?.convocada).toBe(true)
    expect(porPersona.get(carla.personaId)?.convocada).toBe(false)
  })

  it('devuelve null a un entrenador de otro equipo y con un id mal formado', async () => {
    const { partidoId } = await escenario()
    const otroEntrenadorId = await crearEntrenadorDePrueba()

    expect(await obtenerConvocatoriaPartidoEntrenador(otroEntrenadorId, partidoId)).toBeNull()
    expect(await obtenerConvocatoriaPartidoEntrenador(otroEntrenadorId, 'no-es-un-uuid')).toBeNull()
  })
})

describe('guardarConvocatoriaPartido', () => {
  it('guarda la convocatoria y borra la respuesta de quien queda fuera', async () => {
    const { entrenadorId, partidoId, eventoId, ana, bea } = await escenario()
    await registrarRespuestaAsistenciaDeportista(ana.usuarioId, { eventoId }, 'confirmado')
    await registrarRespuestaAsistenciaDeportista(bea.usuarioId, { eventoId }, 'confirmado')

    expect(await guardarConvocatoriaPartido(entrenadorId, partidoId, [bea.personaId])).toEqual({ ok: true })

    const { data: partido } = await admin
      .from('partidos')
      .select('convocatoria_generada_en, convocatoria_generada_por')
      .eq('id', partidoId)
      .single()
    expect(partido?.convocatoria_generada_en).not.toBeNull()
    expect(partido?.convocatoria_generada_por).toBe(entrenadorId)

    const { data: convocadas } = await admin.from('convocatorias_partido').select('deportista_id').eq('partido_id', partidoId)
    expect(convocadas?.map((c) => c.deportista_id)).toEqual([bea.personaId])

    const { data: respuestas } = await admin.from('asistencias_evento').select('deportista_id').eq('evento_id', eventoId)
    expect(respuestas?.map((r) => r.deportista_id)).toEqual([bea.personaId])
  })

  it('al editarla sustituye la lista completa', async () => {
    const { entrenadorId, partidoId, ana, bea, carla } = await escenario()
    await guardarConvocatoriaPartido(entrenadorId, partidoId, [ana.personaId, bea.personaId])
    await guardarConvocatoriaPartido(entrenadorId, partidoId, [carla.personaId])

    const { data: convocadas } = await admin.from('convocatorias_partido').select('deportista_id').eq('partido_id', partidoId)
    expect(convocadas?.map((c) => c.deportista_id)).toEqual([carla.personaId])
  })

  it('también la puede guardar el entrenador secundario', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorSecundarioId: entrenadorId })
    const { partidoId } = await crearPartidoDePrueba(equipoId)
    const ana = await darDeAltaDeportistaDePrueba(equipoId)

    expect(await guardarConvocatoriaPartido(entrenadorId, partidoId, [ana.personaId])).toEqual({ ok: true })
  })

  it('rechaza a un entrenador de otro equipo', async () => {
    const { partidoId, ana } = await escenario()
    const otroEntrenadorId = await crearEntrenadorDePrueba()

    expect(await guardarConvocatoriaPartido(otroEntrenadorId, partidoId, [ana.personaId])).toMatchObject({ ok: false })
  })

  it('rechaza convocar a quien no tiene alta activa en el equipo', async () => {
    const { entrenadorId, partidoId } = await escenario()
    const otroEquipoId = await crearEquipoDePrueba()
    const ajena = await darDeAltaDeportistaDePrueba(otroEquipoId)

    expect(await guardarConvocatoriaPartido(entrenadorId, partidoId, [ajena.personaId])).toMatchObject({ ok: false })
    const { data: partido } = await admin.from('partidos').select('convocatoria_generada_en').eq('id', partidoId).single()
    expect(partido?.convocatoria_generada_en).toBeNull()
  })

  it('rechaza un partido ya jugado o cancelado', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    const { fechaISO } = fechaHoyEnZonaClub(zona)
    const pasado = await crearPartidoDePrueba(equipoId, { fechaHoraISO: construirFechaHora(zona, sumarDias(fechaISO, -2), '18:00') })
    const cancelado = await crearPartidoDePrueba(equipoId, { estado: 'cancelado' })

    expect(await guardarConvocatoriaPartido(entrenadorId, pasado.partidoId, [])).toMatchObject({ ok: false })
    expect(await guardarConvocatoriaPartido(entrenadorId, cancelado.partidoId, [])).toMatchObject({ ok: false })
  })
})

describe('convocatoria en la vista Deportista', () => {
  it('sin convocatoria, `convocatoria` es null y se puede responder', async () => {
    const { equipoId, eventoId, ana } = await escenario()

    expect((await obtenerProximoPartidoDeportista([equipoId], ana.usuarioId))?.convocatoria).toBeNull()
    expect((await registrarRespuestaAsistenciaDeportista(ana.usuarioId, { eventoId }, 'confirmado')).ok).toBe(true)
  })

  it('distingue en/fuera de convocatoria en próximo partido, calendario y Mi semana', async () => {
    const { entrenadorId, equipoId, partidoId, ana, bea } = await escenario()
    await guardarConvocatoriaPartido(entrenadorId, partidoId, [ana.personaId])

    expect((await obtenerProximoPartidoDeportista([equipoId], ana.usuarioId))?.convocatoria).toBe('en_convocatoria')
    expect((await obtenerProximoPartidoDeportista([equipoId], bea.usuarioId))?.convocatoria).toBe('fuera_convocatoria')

    const calendario = await obtenerCalendarioPartidosDeportista([equipoId], bea.usuarioId)
    expect(calendario.find((p) => p.id === partidoId)?.convocatoria).toBe('fuera_convocatoria')

    const manana = sumarDias(fechaHoyEnZonaClub(zona).fechaISO, 1)
    const { dias } = await obtenerMiSemanaDeportista([equipoId], lunesDeLaSemana(manana), ana.usuarioId)
    expect(dias.find((d) => d.fecha === manana)?.partidoDetalle?.convocatoria).toBe('en_convocatoria')
  })

  it('es null para quien no es deportista del equipo (el entrenador)', async () => {
    const { entrenadorId, equipoId, partidoId, ana } = await escenario()
    await guardarConvocatoriaPartido(entrenadorId, partidoId, [ana.personaId])

    const calendario = await obtenerCalendarioPartidosDeportista([equipoId], entrenadorId)
    expect(calendario.find((p) => p.id === partidoId)?.convocatoria).toBeNull()
  })

  it('rechaza la respuesta de asistencia de quien está fuera de convocatoria', async () => {
    const { entrenadorId, partidoId, eventoId, ana, bea } = await escenario()
    await guardarConvocatoriaPartido(entrenadorId, partidoId, [ana.personaId])

    expect(await registrarRespuestaAsistenciaDeportista(bea.usuarioId, { eventoId }, 'confirmado')).toEqual({
      ok: false,
      error: 'No estás en la convocatoria de este partido',
    })
    expect((await registrarRespuestaAsistenciaDeportista(ana.usuarioId, { eventoId }, 'confirmado')).ok).toBe(true)
  })
})

describe('convocatoria en la asistencia del entrenador', () => {
  it('el detalle y el resumen de hoy cuentan solo a las convocadas', async () => {
    const { entrenadorId, equipoId, partidoId, eventoId, ana, bea } = await escenario()
    await guardarConvocatoriaPartido(entrenadorId, partidoId, [ana.personaId, bea.personaId])
    await registrarRespuestaAsistenciaDeportista(ana.usuarioId, { eventoId }, 'confirmado')
    // La convocatoria solo se genera en un partido futuro; para el resumen de
    // hoy se mueve después el evento a hoy.
    await admin.from('eventos').update({ fecha_hora: construirFechaHora(zona, fechaHoyEnZonaClub(zona).fechaISO, '12:00') }).eq('id', eventoId)

    const detalle = await obtenerAsistenciaEventoEntrenador(entrenadorId, eventoId)
    expect(detalle?.map((d) => d.personaId).sort()).toEqual([ana.personaId, bea.personaId].sort())

    const resumen = await obtenerResumenAsistenciaEntrenador([equipoId], entrenadorId)
    expect(resumen.eventos.find((e) => e.eventoId === eventoId)).toMatchObject({ totalRoster: 2, confirmados: 1, pendientes: 1 })
  })
})

describe('exportación de datos (feature #585)', () => {
  it('incluye las convocatorias de la persona', async () => {
    const { entrenadorId, partidoId, ana } = await escenario()
    await guardarConvocatoriaPartido(entrenadorId, partidoId, [ana.personaId])

    const datos = await conTransaccionPropietario((client) => obtenerDatosExportablesPersona(client, ana.personaId))

    expect(datos?.convocatorias).toHaveLength(1)
  })
})

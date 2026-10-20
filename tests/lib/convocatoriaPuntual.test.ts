import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import {
  guardarConvocatoriaPartido,
  obtenerConvocablesOtrosEquipos,
  obtenerConvocatoriaPartidoEntrenador,
} from '@/lib/entrenador/convocatoriaPartido'
import { registrarRespuestaAsistenciaDeportista } from '@/lib/deportista/registrarRespuestaAsistenciaDeportista'
import { obtenerProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import { obtenerCalendarioPartidosDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { obtenerMiSemanaDeportista, lunesDeLaSemana } from '@/lib/deportista/obtenerMiSemanaDeportista'
import { obtenerMiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'
import { obtenerAsistenciaEventoEntrenador } from '@/lib/entrenador/obtenerAsistenciaEventoEntrenador'
import { obtenerResumenAsistenciaEntrenador } from '@/lib/entrenador/obtenerResumenAsistenciaEntrenador'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// Feature #630: convocatoria puntual de deportistas de otros equipos.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

const MANANA = sumarDias(fechaHoyEnZonaClub(zona).fechaISO, 1)

async function crearEntrenadorDePrueba(): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`entrenador-${randomUUID()}@test.local`, { rol: 'entrenador' })
  return limpieza.usuario(usuarioId)
}

type DatosEquipo = { tipoLiga?: string; categoria: string; genero?: string; entrenadorPrincipalId?: string }

async function crearEquipoDePrueba({ tipoLiga = 'federado', categoria, genero = 'femenino', entrenadorPrincipalId }: DatosEquipo): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('equipos').insert({
    id,
    nombre: `Equipo de prueba ${id}`,
    tipo_liga: tipoLiga,
    categoria,
    genero,
    entrenador_principal_id: entrenadorPrincipalId ?? null,
  })
  if (error) throw new Error(`No se pudo crear el equipo de prueba: ${error.message}`)
  return limpieza.equipo(id)
}

async function crearPartidoDePrueba(equipoId: string, hora = '18:00'): Promise<{ partidoId: string; eventoId: string }> {
  const { data: evento, error } = await admin
    .from('eventos')
    .insert({ tipo: 'partido', equipo_id: equipoId, fecha_hora: construirFechaHora(zona, MANANA, hora), duracion_minutos: 90 })
    .select('id')
    .single()
  if (error || !evento) throw new Error(`No se pudo crear el evento de prueba: ${error?.message}`)
  const { data: partido, error: errorPartido } = await admin
    .from('partidos')
    .insert({ evento_id: evento.id, es_local: true, rival: `Rival ${randomUUID()}`, estado: 'confirmado' })
    .select('id')
    .single()
  if (errorPartido || !partido) throw new Error(`No se pudo crear el partido de prueba: ${errorPartido?.message}`)
  return { partidoId: partido.id as string, eventoId: evento.id as string }
}

async function crearEntrenamientoPuntualDePrueba(equipoId: string, hora: string, entrenadorId: string): Promise<void> {
  const { data: evento, error } = await admin
    .from('eventos')
    .insert({ tipo: 'entrenamiento', equipo_id: equipoId, fecha_hora: construirFechaHora(zona, MANANA, hora), duracion_minutos: 90 })
    .select('id')
    .single()
  if (error || !evento) throw new Error(`No se pudo crear el evento de prueba: ${error?.message}`)
  const { error: errorSesion } = await admin
    .from('sesiones')
    .insert({ evento_id: evento.id, entrenador_asignado_id: entrenadorId, entrenador_real_id: entrenadorId, estado: 'pendiente' })
  if (errorSesion) throw new Error(`No se pudo crear la sesión de prueba: ${errorSesion.message}`)
}

async function darDeAltaDeportistaDePrueba(equipoId: string): Promise<{ usuarioId: string; personaId: string }> {
  const usuarioId = await crearPerfilDePrueba(`deportista-${randomUUID()}@test.local`, { rol: 'deportista' })
  limpieza.usuario(usuarioId)
  const { data: usuario } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  const { error } = await admin.from('equipo_deportistas').insert({ persona_id: usuario!.persona_id, equipo_id: equipoId })
  if (error) throw new Error(`No se pudo dar de alta al deportista de prueba: ${error.message}`)
  return { usuarioId, personaId: usuario!.persona_id as string }
}

/** Partido Cadete femenino federado de mañana, con una deportista propia. */
async function escenario(datosPartido: Partial<DatosEquipo> = {}) {
  const entrenadorId = await crearEntrenadorDePrueba()
  const equipoId = await crearEquipoDePrueba({ categoria: 'cadete', ...datosPartido, entrenadorPrincipalId: entrenadorId })
  const { partidoId, eventoId } = await crearPartidoDePrueba(equipoId)
  const propia = await darDeAltaDeportistaDePrueba(equipoId)
  return { entrenadorId, equipoId, partidoId, eventoId, propia }
}

async function idsConvocables(entrenadorId: string, partidoId: string): Promise<string[]> {
  return (await obtenerConvocablesOtrosEquipos(entrenadorId, partidoId))!.map((d) => d.personaId)
}

describe('obtenerConvocablesOtrosEquipos', () => {
  it('Infantil → partido Cadete del mismo género y organizador ✔, con su equipo y categoría', async () => {
    const { entrenadorId, partidoId, propia } = await escenario()
    const equipoInfantil = await crearEquipoDePrueba({ categoria: 'infantil' })
    const infantil = await darDeAltaDeportistaDePrueba(equipoInfantil)

    const convocables = await obtenerConvocablesOtrosEquipos(entrenadorId, partidoId)

    expect(convocables?.find((d) => d.personaId === infantil.personaId)).toMatchObject({
      equipoNombre: `Equipo de prueba ${equipoInfantil}`,
      categoria: 'infantil',
      convocada: false,
      solape: null,
    })
    // La plantilla propia no sale como "de otros equipos".
    expect(convocables?.some((d) => d.personaId === propia.personaId)).toBe(false)
  })

  it.each(['juvenil', 'junior', 'senior'])('Infantil → partido %s ✔', async (categoria) => {
    const { entrenadorId, partidoId } = await escenario({ categoria })
    const infantil = await darDeAltaDeportistaDePrueba(await crearEquipoDePrueba({ categoria: 'infantil' }))

    expect(await idsConvocables(entrenadorId, partidoId)).toContain(infantil.personaId)
  })

  it('Infantil → partido Infantil de otro equipo ✘; Cadete → partido Infantil ✘', async () => {
    const { entrenadorId, partidoId } = await escenario({ categoria: 'infantil' })
    const infantil = await darDeAltaDeportistaDePrueba(await crearEquipoDePrueba({ categoria: 'infantil' }))
    const cadete = await darDeAltaDeportistaDePrueba(await crearEquipoDePrueba({ categoria: 'cadete' }))

    const ids = await idsConvocables(entrenadorId, partidoId)
    expect(ids).not.toContain(infantil.personaId)
    expect(ids).not.toContain(cadete.personaId)
  })

  it('ADS ↔ federado ✘ en ambos sentidos', async () => {
    const federado = await escenario()
    const deAds = await darDeAltaDeportistaDePrueba(await crearEquipoDePrueba({ tipoLiga: 'ads', categoria: 'infantil' }))
    expect(await idsConvocables(federado.entrenadorId, federado.partidoId)).not.toContain(deAds.personaId)

    const ads = await escenario({ tipoLiga: 'ads' })
    const deFederado = await darDeAltaDeportistaDePrueba(await crearEquipoDePrueba({ categoria: 'infantil' }))
    expect(await idsConvocables(ads.entrenadorId, ads.partidoId)).not.toContain(deFederado.personaId)
  })

  it('Senior autonómica y Cadete → partido nacional (Superliga 2) ✔', async () => {
    const { entrenadorId, partidoId } = await escenario({ tipoLiga: 'nacional', categoria: 'superliga2' })
    const senior = await darDeAltaDeportistaDePrueba(await crearEquipoDePrueba({ categoria: 'senior' }))
    const cadete = await darDeAltaDeportistaDePrueba(await crearEquipoDePrueba({ categoria: 'cadete' }))

    const ids = await idsConvocables(entrenadorId, partidoId)
    expect(ids).toContain(senior.personaId)
    expect(ids).toContain(cadete.personaId)
  })

  it('categorías nuevas de la migración 630: Senior → Primera Nacional ✔, Benjamín → Alevín ✔, Superliga 1 → Primera Nacional ✘', async () => {
    const primeraNacional = await escenario({ tipoLiga: 'nacional', categoria: 'primera_nacional' })
    const senior = await darDeAltaDeportistaDePrueba(await crearEquipoDePrueba({ categoria: 'senior' }))
    const superliga1 = await darDeAltaDeportistaDePrueba(await crearEquipoDePrueba({ tipoLiga: 'nacional', categoria: 'superliga1' }))
    const idsNacional = await idsConvocables(primeraNacional.entrenadorId, primeraNacional.partidoId)
    expect(idsNacional).toContain(senior.personaId)
    expect(idsNacional).not.toContain(superliga1.personaId)

    const alevin = await escenario({ categoria: 'alevin' })
    const benjamin = await darDeAltaDeportistaDePrueba(await crearEquipoDePrueba({ categoria: 'benjamin' }))
    expect(await idsConvocables(alevin.entrenadorId, alevin.partidoId)).toContain(benjamin.personaId)
  })

  it('otro género ✘', async () => {
    const { entrenadorId, partidoId } = await escenario()
    const masculina = await darDeAltaDeportistaDePrueba(await crearEquipoDePrueba({ categoria: 'infantil', genero: 'masculino' }))

    expect(await idsConvocables(entrenadorId, partidoId)).not.toContain(masculina.personaId)
  })

  it('sin alta activa ✘', async () => {
    const { entrenadorId, partidoId } = await escenario()
    const equipoInfantil = await crearEquipoDePrueba({ categoria: 'infantil' })
    const deBaja = await darDeAltaDeportistaDePrueba(equipoInfantil)
    await admin
      .from('equipo_deportistas')
      .update({ fecha_baja: fechaHoyEnZonaClub(zona).fechaISO })
      .eq('persona_id', deBaja.personaId)
      .eq('equipo_id', equipoInfantil)

    expect(await idsConvocables(entrenadorId, partidoId)).not.toContain(deBaja.personaId)
  })

  it('avisa si su equipo tiene partido o entrenamiento a la misma hora, sin excluirla', async () => {
    const { entrenadorId, partidoId } = await escenario()
    const equipoConPartido = await crearEquipoDePrueba({ categoria: 'infantil' })
    await crearPartidoDePrueba(equipoConPartido, '18:30')
    const conPartido = await darDeAltaDeportistaDePrueba(equipoConPartido)
    const equipoConEntreno = await crearEquipoDePrueba({ categoria: 'infantil' })
    await crearEntrenamientoPuntualDePrueba(equipoConEntreno, '19:00', entrenadorId)
    const conEntreno = await darDeAltaDeportistaDePrueba(equipoConEntreno)
    const equipoLibre = await crearEquipoDePrueba({ categoria: 'infantil' })
    await crearEntrenamientoPuntualDePrueba(equipoLibre, '10:00', entrenadorId)
    const libre = await darDeAltaDeportistaDePrueba(equipoLibre)

    const porPersona = new Map((await obtenerConvocablesOtrosEquipos(entrenadorId, partidoId))!.map((d) => [d.personaId, d]))

    expect(porPersona.get(conPartido.personaId)?.solape).toBe('partido')
    expect(porPersona.get(conEntreno.personaId)?.solape).toBe('entrenamiento')
    expect(porPersona.get(libre.personaId)?.solape).toBeNull()
  })

  it('null para un entrenador de otro equipo', async () => {
    const { partidoId } = await escenario()
    expect(await obtenerConvocablesOtrosEquipos(await crearEntrenadorDePrueba(), partidoId)).toBeNull()
  })
})

describe('guardarConvocatoriaPartido con deportistas de otros equipos', () => {
  it('guarda a una convocable y la devuelve en `otrosEquipos` al recargar', async () => {
    const { entrenadorId, partidoId, propia } = await escenario()
    const equipoInfantil = await crearEquipoDePrueba({ categoria: 'infantil' })
    const infantil = await darDeAltaDeportistaDePrueba(equipoInfantil)

    expect(await guardarConvocatoriaPartido(entrenadorId, partidoId, [propia.personaId, infantil.personaId])).toEqual({ ok: true })

    const convocatoria = await obtenerConvocatoriaPartidoEntrenador(entrenadorId, partidoId)
    expect(convocatoria?.deportistas.map((d) => d.personaId)).toEqual([propia.personaId])
    expect(convocatoria?.otrosEquipos).toEqual([
      expect.objectContaining({ personaId: infantil.personaId, convocada: true, equipoNombre: `Equipo de prueba ${equipoInfantil}`, categoria: 'infantil' }),
    ])
  })

  it('el servidor rechaza a quien no cumple las reglas y no guarda nada', async () => {
    const { entrenadorId, partidoId, propia } = await escenario()
    const cadeteDeOtroEquipo = await darDeAltaDeportistaDePrueba(await crearEquipoDePrueba({ categoria: 'cadete' }))

    expect(await guardarConvocatoriaPartido(entrenadorId, partidoId, [propia.personaId, cadeteDeOtroEquipo.personaId])).toMatchObject({ ok: false })
    const { data: partido } = await admin.from('partidos').select('convocatoria_generada_en').eq('id', partidoId).single()
    expect(partido?.convocatoria_generada_en).toBeNull()
  })
})

describe('vistas de la deportista convocada desde otro equipo', () => {
  async function convocadaDeFuera() {
    const base = await escenario()
    const equipoInfantil = await crearEquipoDePrueba({ categoria: 'infantil' })
    const infantil = await darDeAltaDeportistaDePrueba(equipoInfantil)
    await guardarConvocatoriaPartido(base.entrenadorId, base.partidoId, [base.propia.personaId, infantil.personaId])
    return { ...base, equipoInfantil, infantil }
  }

  it('ve el partido en Próximo partido, Próximos/Resultados (calendario) y Mi semana, "En convocatoria"', async () => {
    const { partidoId, equipoInfantil, infantil } = await convocadaDeFuera()

    const proximo = await obtenerProximoPartidoDeportista([equipoInfantil], infantil.usuarioId)
    expect(proximo).toMatchObject({ id: partidoId, convocatoria: 'en_convocatoria' })

    const calendario = await obtenerCalendarioPartidosDeportista([equipoInfantil], infantil.usuarioId, undefined, { conConvocatoriasPuntuales: true })
    expect(calendario.find((p) => p.id === partidoId)?.convocatoria).toBe('en_convocatoria')

    const { dias } = await obtenerMiSemanaDeportista([equipoInfantil], lunesDeLaSemana(MANANA), infantil.usuarioId)
    expect(dias.find((d) => d.fecha === MANANA)?.partidoDetalle).toMatchObject({ id: partidoId, convocatoria: 'en_convocatoria' })
  })

  it('también desde la vista Familia (con `personaDeportistaId`)', async () => {
    const { partidoId, equipoInfantil, infantil, entrenadorId } = await convocadaDeFuera()
    // Quien mira es otra cuenta: solo cuenta la persona por la que se consulta.
    const proximo = await obtenerProximoPartidoDeportista([equipoInfantil], entrenadorId, infantil.personaId)
    expect(proximo?.id).toBe(partidoId)

    const calendario = await obtenerCalendarioPartidosDeportista([equipoInfantil], entrenadorId, infantil.personaId, { conConvocatoriasPuntuales: true })
    expect(calendario.some((p) => p.id === partidoId)).toBe(true)

    const { dias } = await obtenerMiSemanaDeportista([equipoInfantil], lunesDeLaSemana(MANANA), entrenadorId, infantil.personaId)
    expect(dias.find((d) => d.fecha === MANANA)?.partidoDetalle?.id).toBe(partidoId)
  })

  it('sin la opción, el calendario (uso del Entrenador) no suma convocatorias puntuales', async () => {
    const { partidoId, equipoInfantil, infantil } = await convocadaDeFuera()

    const calendario = await obtenerCalendarioPartidosDeportista([equipoInfantil], infantil.usuarioId)
    expect(calendario.some((p) => p.id === partidoId)).toBe(false)
  })

  it('puede responder "¿Asistirás?"; no cuenta en la asistencia ni la plantilla del equipo que la convoca', async () => {
    const { entrenadorId, equipoId, eventoId, propia, infantil, equipoInfantil } = await convocadaDeFuera()

    expect((await registrarRespuestaAsistenciaDeportista(infantil.usuarioId, { eventoId }, 'confirmado')).ok).toBe(true)
    await registrarRespuestaAsistenciaDeportista(propia.usuarioId, { eventoId }, 'rechazado')

    const detalle = await obtenerAsistenciaEventoEntrenador(entrenadorId, eventoId)
    expect(detalle?.map((d) => d.personaId)).toEqual([propia.personaId])

    await admin.from('eventos').update({ fecha_hora: construirFechaHora(zona, fechaHoyEnZonaClub(zona).fechaISO, '23:00') }).eq('id', eventoId)
    const resumen = await obtenerResumenAsistenciaEntrenador([equipoId], entrenadorId)
    expect(resumen.eventos.find((e) => e.eventoId === eventoId)).toMatchObject({ totalRoster: 1, confirmados: 0, noAsisten: 1, pendientes: 0 })

    // No entra en la plantilla del equipo que la convoca, y su "Mi equipo" sigue siendo el suyo.
    const equipoQueConvoca = await obtenerMiEquipoDeportista([equipoId], propia.personaId, propia.usuarioId)
    expect(equipoQueConvoca?.jugadores.map((j) => j.personaId)).toEqual([propia.personaId])
    const suEquipo = await obtenerMiEquipoDeportista([equipoInfantil], infantil.personaId, infantil.usuarioId)
    expect(suEquipo?.id).toBe(equipoInfantil)
    expect(suEquipo?.jugadores.map((j) => j.personaId)).toEqual([infantil.personaId])
  })

  it('al desconvocarla desaparece de sus vistas y se borra su respuesta', async () => {
    const { entrenadorId, partidoId, eventoId, propia, equipoInfantil, infantil } = await convocadaDeFuera()
    await registrarRespuestaAsistenciaDeportista(infantil.usuarioId, { eventoId }, 'confirmado')

    await guardarConvocatoriaPartido(entrenadorId, partidoId, [propia.personaId])

    expect((await obtenerProximoPartidoDeportista([equipoInfantil], infantil.usuarioId))?.id ?? null).not.toBe(partidoId)
    const calendario = await obtenerCalendarioPartidosDeportista([equipoInfantil], infantil.usuarioId, undefined, { conConvocatoriasPuntuales: true })
    expect(calendario.some((p) => p.id === partidoId)).toBe(false)
    const { data: respuestas } = await admin.from('asistencias_evento').select('id').eq('evento_id', eventoId).eq('deportista_id', infantil.personaId)
    expect(respuestas).toEqual([])
    expect(await registrarRespuestaAsistenciaDeportista(infantil.usuarioId, { eventoId }, 'confirmado')).toMatchObject({ ok: false })
  })
})

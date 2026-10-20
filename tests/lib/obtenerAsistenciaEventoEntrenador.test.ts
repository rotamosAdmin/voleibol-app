import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { obtenerAsistenciaEventoEntrenador } from '@/lib/entrenador/obtenerAsistenciaEventoEntrenador'
import { fechaHoyEnZonaClub, construirFechaHora, horaAhoraEnZonaClub, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEntrenadorDePrueba(): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`entrenador-${randomUUID()}@test.local`, { rol: 'entrenador' })
  limpieza.usuario(usuarioId)
  return usuarioId
}

async function crearEquipoDePrueba(opciones: { entrenadorPrincipalId?: string; entrenadorSecundarioId?: string } = {}): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({
    id,
    nombre: `Equipo de prueba ${id}`,
    entrenador_principal_id: opciones.entrenadorPrincipalId ?? null,
    entrenador_secundario_id: opciones.entrenadorSecundarioId ?? null,
  })
  limpieza.equipo(id)
  return id
}

async function crearEventoDeHoyDePrueba(equipoId: string): Promise<string> {
  const { fechaISO } = fechaHoyEnZonaClub(zona)
  const { data, error } = await admin
    .from('eventos')
    .insert({ tipo: 'entrenamiento', equipo_id: equipoId, fecha_hora: construirFechaHora(zona, fechaISO, horaAhoraEnZonaClub(zona)), estado: 'pendiente' })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el evento de prueba: ${error?.message}`)
  return data.id as string
}

async function darDeAltaDeportistaDePrueba(
  equipoId: string,
  opciones: { fechaBaja?: string } = {}
): Promise<{ usuarioId: string; personaId: string }> {
  const usuarioId = await crearPerfilDePrueba(`deportista-${randomUUID()}@test.local`, { rol: 'deportista' })
  limpieza.usuario(usuarioId)
  const { data: usuario } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  const { error } = await admin.from('equipo_deportistas').insert({
    persona_id: usuario!.persona_id,
    equipo_id: equipoId,
    fecha_alta: opciones.fechaBaja ? '2019-01-01' : undefined,
    fecha_baja: opciones.fechaBaja ?? null,
  })
  if (error) throw new Error(`No se pudo dar de alta al deportista de prueba: ${error.message}`)
  return { usuarioId, personaId: usuario!.persona_id as string }
}

async function responderAsistenciaDePrueba(
  eventoId: string,
  deportistaId: string,
  estado: 'confirmado' | 'rechazado',
  motivo: string | null = null
) {
  const { error } = await admin
    .from('asistencias_evento')
    .insert({ evento_id: eventoId, deportista_id: deportistaId, estado, motivo, respondido_en: new Date().toISOString() })
  if (error) throw new Error(`No se pudo registrar la asistencia de prueba: ${error.message}`)
}

/** Deportista menor de 14 sin cuenta (feature #579): solo persona + rol + alta en el equipo. */
async function darDeAltaDeportistaSinCuentaDePrueba(equipoId: string): Promise<string> {
  const { data: persona, error } = await admin
    .from('personas')
    .insert({ primer_apellido: '', nombre_pila: `Deportista sin cuenta ${randomUUID()}`, fecha_nacimiento: '2015-12-31', fecha_nacimiento_solo_anio: true })
    .select('id')
    .single()
  if (error || !persona) throw new Error(`No se pudo crear la persona de prueba: ${error?.message}`)
  limpieza.persona(persona.id)
  await admin.from('persona_roles').insert({ persona_id: persona.id, rol: 'deportista' })
  await admin.from('equipo_deportistas').insert({ persona_id: persona.id, equipo_id: equipoId })
  return persona.id as string
}

describe('obtenerAsistenciaEventoEntrenador', () => {
  it('incluye a un deportista sin cuenta, con su respuesta (feature #579)', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    const eventoId = await crearEventoDeHoyDePrueba(equipoId)
    const personaId = await darDeAltaDeportistaSinCuentaDePrueba(equipoId)

    await responderAsistenciaDePrueba(eventoId, personaId, 'rechazado', 'Viaje')
    const lista = await obtenerAsistenciaEventoEntrenador(entrenadorId, eventoId)

    expect(lista).toEqual([expect.objectContaining({ personaId, estado: 'rechazado', motivo: 'Viaje' })])
  })

  it('devuelve el roster activo con su respuesta y motivo, y a quien no ha respondido como pendiente', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorPrincipalId: entrenadorId })
    const eventoId = await crearEventoDeHoyDePrueba(equipoId)

    const confirmada = await darDeAltaDeportistaDePrueba(equipoId)
    const rechazada = await darDeAltaDeportistaDePrueba(equipoId)
    const pendiente = await darDeAltaDeportistaDePrueba(equipoId)
    await darDeAltaDeportistaDePrueba(equipoId, { fechaBaja: '2020-01-01' }) // de baja — fuera de la lista

    await responderAsistenciaDePrueba(eventoId, confirmada.personaId, 'confirmado')
    await responderAsistenciaDePrueba(eventoId, rechazada.personaId, 'rechazado', 'Lesión')

    const jugadoras = await obtenerAsistenciaEventoEntrenador(entrenadorId, eventoId)

    expect(jugadoras).toHaveLength(3)
    const porPersona = new Map(jugadoras!.map((j) => [j.personaId, j]))
    expect(porPersona.get(confirmada.personaId)).toMatchObject({ estado: 'confirmado', motivo: null })
    expect(porPersona.get(rechazada.personaId)).toMatchObject({ estado: 'rechazado', motivo: 'Lesión' })
    expect(porPersona.get(pendiente.personaId)).toMatchObject({ estado: 'pendiente', motivo: null })
  })

  it('también lo devuelve al entrenador secundario', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const equipoId = await crearEquipoDePrueba({ entrenadorSecundarioId: entrenadorId })
    const eventoId = await crearEventoDeHoyDePrueba(equipoId)
    await darDeAltaDeportistaDePrueba(equipoId)

    expect(await obtenerAsistenciaEventoEntrenador(entrenadorId, eventoId)).toHaveLength(1)
  })

  it('devuelve null si el evento es de un equipo que no entrena', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    const otroEntrenadorId = await crearEntrenadorDePrueba()
    const equipoAjenoId = await crearEquipoDePrueba({ entrenadorPrincipalId: otroEntrenadorId })
    const eventoId = await crearEventoDeHoyDePrueba(equipoAjenoId)
    await darDeAltaDeportistaDePrueba(equipoAjenoId)

    expect(await obtenerAsistenciaEventoEntrenador(entrenadorId, eventoId)).toBeNull()
  })

  it('devuelve null con un id mal formado, sin llegar a Postgres', async () => {
    const entrenadorId = await crearEntrenadorDePrueba()
    expect(await obtenerAsistenciaEventoEntrenador(entrenadorId, 'no-es-un-uuid')).toBeNull()
  })
})

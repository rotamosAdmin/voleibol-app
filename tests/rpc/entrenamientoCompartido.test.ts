import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { admin, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { ejecutarComo } from '../setup/ejecutarComo'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { relacionUna } from '../setup/relacionUna'
import { actualizarComparticionHorario } from '@/lib/db/comparticionHorarios'

// Feature #827: dos horarios de equipos distintos en la misma cancha y franja
// enlazados con compartido_con_id. El trigger comprobar_conflicto_al_generar_sesion()
// (vía existe_solape(p_excluir_fusionados => true)) no los trata como
// conflicto, y actualizarComparticionHorario() solo enlaza parejas válidas.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de prueba "${usuario}": ${error?.message}`)
  return data.id as string
}

async function crearEquipo(entrenadorId: string): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('equipos').insert({ id, nombre: `Equipo compartido ${id}`, entrenador_principal_id: entrenadorId })
  if (error) throw error
  return limpieza.equipo(id)
}

async function crearCancha(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón compartido ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha ${canchaId}` })
  limpieza.pabellon(pabellonId)
  return canchaId
}

async function crearHorario(datos: { equipoId: string; canchaId: string; entrenadorId: string; horaInicio?: string; duracion?: number }): Promise<string> {
  const id = randomUUID()
  const { error } = await admin.from('horarios_planificados').insert({
    id,
    equipo_id: datos.equipoId,
    cancha_id: datos.canchaId,
    entrenador_habitual_id: datos.entrenadorId,
    dia_semana: 1,
    hora_inicio: datos.horaInicio ?? '19:00',
    duracion_minutos: datos.duracion ?? 90,
  })
  if (error) throw error
  return id
}

async function compartidoCon(horarioId: string): Promise<string | null> {
  const { data } = await admin.from('horarios_planificados').select('compartido_con_id').eq('id', horarioId).single()
  return (data?.compartido_con_id as string | null) ?? null
}

async function crearEvento(equipoId: string, canchaId: string, fechaHora: string, horarioId: string): Promise<string> {
  const { data, error } = await admin
    .from('eventos')
    .insert({ tipo: 'entrenamiento', equipo_id: equipoId, cancha_id: canchaId, fecha_hora: fechaHora, duracion_minutos: 90, horario_planificado_id: horarioId, estado: 'pendiente' })
    .select('id')
    .single()
  if (error || !data) throw error ?? new Error('No se pudo crear el evento')
  return data.id as string
}

async function conflictoAvisoDeSesion(sesionId: string): Promise<string | null> {
  const { data } = await admin.from('sesiones').select('eventos(conflicto_aviso)').eq('id', sesionId).single()
  return relacionUna<{ conflicto_aviso: string | null }>(data?.eventos)?.conflicto_aviso ?? null
}

// Compartir un horario es de la gestión deportiva (Admin › Temporadas, importar
// horarios): el RLS de horarios_planificados no deja a un entrenador (techdebt #984).
describe('entrenamiento compartido (feature #827)', () => {
  it('enlaza la pareja en ambos sentidos y, al quitarla, libera a las dos', async () => {
    const entrenadorId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCancha()
    const horarioA = await crearHorario({ equipoId: await crearEquipo(entrenadorId), canchaId, entrenadorId })
    const horarioB = await crearHorario({ equipoId: await crearEquipo(entrenadorId), canchaId, entrenadorId })

    const { error } = await ejecutarComo(await idDe('directorTecnico'), (client) => actualizarComparticionHorario(client, horarioA, horarioB))
    expect(error).toBeNull()
    expect(await compartidoCon(horarioA)).toBe(horarioB)
    expect(await compartidoCon(horarioB)).toBe(horarioA)

    await ejecutarComo(await idDe('directorTecnico'), (client) => actualizarComparticionHorario(client, horarioA, null))
    expect(await compartidoCon(horarioA)).toBeNull()
    expect(await compartidoCon(horarioB)).toBeNull()
  })

  it('rechaza compartir con el mismo equipo o en otra franja', async () => {
    const entrenadorId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCancha()
    const equipoId = await crearEquipo(entrenadorId)
    const horarioA = await crearHorario({ equipoId, canchaId, entrenadorId })
    const mismoEquipo = await crearHorario({ equipoId, canchaId, entrenadorId })
    const otraDuracion = await crearHorario({ equipoId: await crearEquipo(entrenadorId), canchaId, entrenadorId, duracion: 60 })

    const conMismoEquipo = await ejecutarComo(await idDe('directorTecnico'), (client) => actualizarComparticionHorario(client, horarioA, mismoEquipo))
    expect(conMismoEquipo.error?.message).toMatch(/otro equipo/)
    const conOtraDuracion = await ejecutarComo(await idDe('directorTecnico'), (client) => actualizarComparticionHorario(client, horarioA, otraDuracion))
    expect(conOtraDuracion.error?.message).toMatch(/misma cancha, día, hora y duración/)
    expect(await compartidoCon(horarioA)).toBeNull()
  })

  it('al generar las sesiones de los dos equipos no marca conflicto ni abre incidencia', async () => {
    const entrenadorId = await idDe('entrenadorPrincipal')
    const canchaId = await crearCancha()
    const equipoA = await crearEquipo(entrenadorId)
    const equipoB = await crearEquipo(entrenadorId)
    const horarioA = await crearHorario({ equipoId: equipoA, canchaId, entrenadorId })
    const horarioB = await crearHorario({ equipoId: equipoB, canchaId, entrenadorId })
    await ejecutarComo(await idDe('directorTecnico'), (client) => actualizarComparticionHorario(client, horarioA, horarioB))
    const fechaHora = new Date().toISOString()

    const sesionA = randomUUID()
    await admin.from('sesiones').insert({ id: sesionA, evento_id: await crearEvento(equipoA, canchaId, fechaHora, horarioA), estado: 'pendiente' })

    const eventoB = await crearEvento(equipoB, canchaId, fechaHora, horarioB)
    const sesionB = randomUUID()
    const { error } = await ejecutarComo(entrenadorId, (client) =>
      client.query(
        `insert into sesiones (id, evento_id, entrenador_asignado_id, entrenador_real_id, estado)
         values ($1, $2, $3, $3, 'pendiente')`,
        [sesionB, eventoB, entrenadorId]
      )
    )
    expect(error).toBeNull()

    expect(await conflictoAvisoDeSesion(sesionA)).toBeNull()
    expect(await conflictoAvisoDeSesion(sesionB)).toBeNull()
    const { data: incidencia } = await admin
      .from('incidencias')
      .select('id')
      .eq('sesion_id', sesionB)
      .eq('tipo', 'conflicto_horario')
      .maybeSingle()
    expect(incidencia).toBeNull()
  })
})

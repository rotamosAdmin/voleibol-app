import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, vi } from 'vitest'
import { registrarRespuestaAsistenciaDeportista } from '@/lib/deportista/registrarRespuestaAsistenciaDeportista'
import { fechaHoyEnZonaClub, construirFechaHoraDeHoy, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { admin, crearPerfilDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Techdebt #983: si al responder la asistencia la deportista materializa una
// sesión que choca con otra, el gestor de material recibe el aviso de la
// incidencia de conflicto. Una deportista no ve incidencias (RLS) salvo las
// que ha reportado, y esta la reporta ella: el trigger de conflicto pone
// como `reportado_por` a quien materializa la sesión.

const notificados = vi.hoisted(() => [] as string[])
vi.mock('@/lib/notificarIncidencia', async (original) => ({
  ...(await original<typeof import('@/lib/notificarIncidencia')>()),
  notificarIncidencia: vi.fn(async (incidenciaId: string) => {
    notificados.push(incidenciaId)
    return { ok: true }
  }),
}))

const zona = ZONA_HORARIA_POR_DEFECTO
const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

describe('registrarRespuestaAsistenciaDeportista: aviso de conflicto', () => {
  it('al materializar una sesión en conflicto, avisa de su incidencia', async () => {
    const entrenador = limpieza.usuario(await crearPerfilDePrueba(`aviso-983-entrenador-${randomUUID()}@test.local`, { rol: 'entrenador' }))
    const deportista = limpieza.usuario(await crearPerfilDePrueba(`aviso-983-deportista-${randomUUID()}@test.local`, { rol: 'deportista' }))

    const pabellonId = limpieza.pabellon(randomUUID())
    const canchaId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón aviso 983 ${pabellonId}` })
    await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha aviso 983 ${canchaId}` })
    const equipoId = limpieza.equipo(randomUUID())
    const { error: errorEquipo } = await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo aviso 983 ${equipoId}`, entrenador_principal_id: entrenador })
    if (errorEquipo) throw errorEquipo
    const { error: errorAlta } = await admin.from('equipo_deportistas').insert({ persona_id: await personaIdDe(deportista), equipo_id: equipoId })
    if (errorAlta) throw errorAlta

    const { fechaISO, diaSemana } = fechaHoyEnZonaClub(zona)
    const horaInicio = '11:00'
    const { data: horario, error: errorHorario } = await admin
      .from('horarios_planificados')
      .insert({
        equipo_id: equipoId,
        cancha_id: canchaId,
        entrenador_habitual_id: entrenador,
        dia_semana: diaSemana,
        hora_inicio: horaInicio,
        duracion_minutos: 90,
        vigente_desde: '2020-01-01',
      })
      .select('id')
      .single()
    if (errorHorario || !horario) throw new Error(`No se pudo crear el horario: ${errorHorario?.message}`)

    // Sesión ya existente en la misma cancha y hora.
    const { data: eventoChoque } = await admin
      .from('eventos')
      .insert({ tipo: 'entrenamiento', equipo_id: equipoId, cancha_id: canchaId, fecha_hora: construirFechaHoraDeHoy(zona, horaInicio), duracion_minutos: 90 })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: eventoChoque!.id, estado: 'pendiente' })

    const resultado = await registrarRespuestaAsistenciaDeportista(deportista, { horarioPlanificadoId: horario.id, fecha: fechaISO }, 'confirmado')
    expect(resultado.ok).toBe(true)

    const { data: incidencia } = await admin
      .from('operaciones')
      .select('id, incidencias!inner(tipo), sesiones!inner(eventos!inner(horario_planificado_id))')
      .eq('incidencias.tipo', 'conflicto_horario')
      .eq('sesiones.eventos.horario_planificado_id', horario.id)
      .single()
    expect(incidencia).not.toBeNull()
    expect(notificados).toContain(incidencia!.id)
  })
})

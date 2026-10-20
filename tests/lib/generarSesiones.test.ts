import { randomUUID } from 'node:crypto'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { asegurarSesionesDeHoy } from '@/lib/generarSesiones'
import { fechaHoyEnZonaClub, construirFechaHoraDeHoy, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { admin, crearPerfilDePrueba, borrarUsuarioDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { relacionUna } from '../setup/relacionUna'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

const limpieza = registroDeLimpieza()

// Techdebt #296: entrenador propio de este fichero, en vez de reutilizar
// principal@test.local — asegurarSesionesDeHoy() barre TODOS los
// horarios_planificados de un entrenador sin acotar por equipo, así que
// compartir un entrenador con otros ficheros expone una carrera real: si
// otro fichero borra su propia cancha/equipo justo entre el SELECT y el
// INSERT de uno de SUS horarios (limpieza al terminar cada test, ver
// tests/setup/limpiezaDatosPrueba.ts), la sesión ajena falla por FK y
// aborta la llamada entera de este test. Con un entrenador exclusivo,
// ningún otro fichero puede crear horarios que este barrido recoja.
let idEntrenador: string
beforeAll(async () => {
  idEntrenador = await crearPerfilDePrueba(`generar-sesiones-${randomUUID()}@test.local`, {
    nombre: 'Entrenador de prueba (generarSesiones)',
  })
})
afterAll(async () => {
  await limpieza.limpiar()
  await borrarUsuarioDePrueba(idEntrenador)
})

// Regresión de la techdebt #171 (pendiente desde la #155/119.7):
// asegurarSesionesDeHoy() corre en cada carga de app/entrenador/page.tsx —
// cualquier regresión aquí es visible de inmediato para todos los
// entrenadores. Cubre generación, idempotencia, respeto de una cancelación
// pendiente, y detección de conflicto al generar (trigger
// comprobar_conflicto_al_generar_sesion, que usa app_current_user_id()).

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  limpieza.pabellon(pabellonId)
  return canchaId
}

async function crearEquipoDePrueba(entrenadorPrincipalId: string): Promise<string> {
  const id = randomUUID()
  const { error } = await admin
    .from('equipos')
    .insert({ id, nombre: `Equipo de prueba ${id}`, entrenador_principal_id: entrenadorPrincipalId })
  if (error) throw error
  return limpieza.equipo(id)
}

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return data.id as string
}

async function crearHorarioDePrueba(datos: {
  equipoId: string
  canchaId: string
  entrenadorHabitualId: string
  horaInicio?: string
}): Promise<string> {
  const { diaSemana } = fechaHoyEnZonaClub(zona)
  const { data, error } = await admin
    .from('horarios_planificados')
    .insert({
      equipo_id: datos.equipoId,
      cancha_id: datos.canchaId,
      entrenador_habitual_id: datos.entrenadorHabitualId,
      dia_semana: diaSemana,
      hora_inicio: datos.horaInicio ?? '17:00',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el horario de prueba: ${error?.message}`)
  return data.id as string
}

describe('asegurarSesionesDeHoy', () => {
  // bugfix #264: reintento pragmático ante contención de recursos de la
  // máquina de desarrollo (Docker Desktop sosteniendo el stack completo de
  // Supabase local) que puede agotar el timeout en este test en concreto
  // (6+ round-trips secuenciales dentro de una transacción) — no ataca
  // ningún bug de lógica, ver docs/TESTING.md.
  it('genera la sesión de hoy para un horario recurrente vigente y no la duplica en una segunda llamada', { retry: 1 }, async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idEntrenador)
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId, entrenadorHabitualId: idEntrenador })

    const primeraLlamada = await asegurarSesionesDeHoy(idEntrenador)

    // Issue #325 (Fase 3, contract): horario_planificado_id vive ahora en eventos.
    const { data: trasPrimera } = await admin
      .from('sesiones')
      .select('id, eventos!inner(horario_planificado_id)')
      .eq('eventos.horario_planificado_id', horarioId)
    expect(trasPrimera?.length).toBe(1)

    const nuestraSesion = primeraLlamada.find((s) => s.horario_planificado_id === horarioId)
    expect(nuestraSesion).toBeTruthy()
    expect(nuestraSesion!.equipos.nombre).toMatch(/Equipo de prueba/)
    expect(nuestraSesion!.canchas.nombre).toMatch(/Cancha de prueba/)
    expect(nuestraSesion!.entrenador_real?.nombre).toBeTruthy()
    expect(nuestraSesion!.estado).toBe('pendiente')

    await asegurarSesionesDeHoy(idEntrenador)

    const { data: trasSegunda } = await admin
      .from('sesiones')
      .select('id, eventos!inner(horario_planificado_id)')
      .eq('eventos.horario_planificado_id', horarioId)
    expect(trasSegunda?.length).toBe(1)
  })

  it('si la ocurrencia de hoy tenía una cancelación pendiente, la sesión nace cancelada y el override se retira', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idEntrenador)
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId, entrenadorHabitualId: idEntrenador })
    const { fechaISO } = fechaHoyEnZonaClub(zona)

    await admin
      .from('horarios_ocurrencias_canceladas')
      .insert({ horario_planificado_id: horarioId, fecha: fechaISO, motivo: 'problema_pabellon' })

    await asegurarSesionesDeHoy(idEntrenador)

    // Issue #325 (Fase 3, contract): horario_planificado_id/motivo_cancelacion
    // viven ahora en eventos.
    const { data: sesion } = await admin
      .from('sesiones')
      .select('estado, eventos!inner(horario_planificado_id, motivo_cancelacion)')
      .eq('eventos.horario_planificado_id', horarioId)
      .single()
    expect(sesion?.estado).toBe('cancelada')
    expect(relacionUna<{ motivo_cancelacion: string | null }>(sesion?.eventos)?.motivo_cancelacion).toBe('problema_pabellon')

    const { data: overrideSigueAhi } = await admin
      .from('horarios_ocurrencias_canceladas')
      .select('id')
      .eq('horario_planificado_id', horarioId)
      .maybeSingle()
    expect(overrideSigueAhi).toBeNull()
  })

  it('si al generarse la sesión hay conflicto con otra ya existente, crea la incidencia con el reportado_por correcto', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idEntrenador)
    const horaInicio = '11:00'
    const horarioId = await crearHorarioDePrueba({ equipoId, canchaId, entrenadorHabitualId: idEntrenador, horaInicio })

    // Sesión puntual ya existente que ocupa el mismo hueco (cancha + horario)
    // en el que se va a generar la sesión recurrente de hoy.
    // Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
    // duracion_minutos/horario_planificado_id/conflicto_aviso viven ahora en eventos.
    const fechaHoraChoque = construirFechaHoraDeHoy(zona, horaInicio)
    const { data: eventoChoque } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: fechaHoraChoque,
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: eventoChoque!.id, estado: 'pendiente' })

    await asegurarSesionesDeHoy(idEntrenador)

    const { data: sesionGenerada } = await admin
      .from('sesiones')
      .select('id, eventos!inner(horario_planificado_id, conflicto_aviso)')
      .eq('eventos.horario_planificado_id', horarioId)
      .single()
    expect(relacionUna<{ conflicto_aviso: string | null }>(sesionGenerada?.eventos)?.conflicto_aviso).not.toBeNull()

    const { data: incidencia } = await admin
      .from('incidencias')
      .select('estado, reportado_por')
      .eq('sesion_id', sesionGenerada!.id)
      .eq('tipo', 'conflicto_horario')
      .maybeSingle()
    expect(incidencia?.estado).toBe('abierta')
    expect(incidencia?.reportado_por).toBe(idEntrenador)
  })

  it('un entrenador sin horarios habituales de hoy no genera nada y devuelve solo lo que ya tuviera asignado', async () => {
    const idAjeno = await idPerfilPorEmail('ajeno@test.local')

    const resultado = await asegurarSesionesDeHoy(idAjeno)
    expect(Array.isArray(resultado)).toBe(true)
  })
})

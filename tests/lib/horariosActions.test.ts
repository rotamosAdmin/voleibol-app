import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import {
  comprobarReasignacionSesionPlanificadaHoy,
  sincronizarEntrenadorSesionPlanificadaHoy,
} from '@/lib/actions/horarios'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// comprobar_reasignacion_sesion_planificada_hoy()/
// sincronizar_entrenador_sesion_planificada_hoy() son SECURITY DEFINER y ya
// comprobaban es_admin() internamente, pero con supabase.rpc() esa excepción
// nunca llegaba a JS (solo `{error}`, ignorado, `data ?? []`). Invocadas por
// SQL directo sí lanzan — lib/actions/horarios.ts debe seguir devolviendo el
// mismo no-op silencioso de siempre, no reventar la Server Action.
//
// (La ruta `/admin/horarios` que originalmente motivó este archivo —
// techdebt #154 — se eliminó por no tener ninguna entrada de navegación: la
// gestión real de horarios vive en la ficha de equipo, ver
// app/admin/temporadas/[id]/equipos/[equipoId]/, con su propia cobertura en
// tests/lib/equiposActions.test.ts.)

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
  const { error } = await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  if (error) throw error
  return limpieza.equipo(id)
}

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return data.id as string
}

async function crearHorarioDePrueba(equipoId: string, canchaId: string, entrenadorId: string): Promise<string> {
  const { data, error } = await admin
    .from('horarios_planificados')
    .insert({ equipo_id: equipoId, cancha_id: canchaId, dia_semana: 1, hora_inicio: '10:00', entrenador_habitual_id: entrenadorId })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el horario de prueba: ${error?.message}`)
  return data.id as string
}

describe('comprobarReasignacionSesionPlanificadaHoy / sincronizarEntrenadorSesionPlanificadaHoy', () => {
  it('un entrenador (no admin) no revienta: comprobar devuelve [] y sincronizar no hace nada', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId, idPrincipal)

    const reasignaciones = await accionComo('entrenadorPrincipal', () =>
      comprobarReasignacionSesionPlanificadaHoy(horarioId, idSecundario)
    )
    expect(reasignaciones).toEqual([])

    // No lanza, y no debe cambiar nada en el horario ni requerir sesión de hoy.
    await expect(
      accionComo('entrenadorPrincipal', () => sincronizarEntrenadorSesionPlanificadaHoy(horarioId, true))
    ).resolves.toBeUndefined()
  })

  it('un admin puede invocar ambas funciones sin sesión de hoy sin que lancen', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId, idPrincipal)

    const reasignaciones = await accionComo('admin', () =>
      comprobarReasignacionSesionPlanificadaHoy(horarioId, idSecundario)
    )
    expect(reasignaciones).toEqual([])

    await expect(
      accionComo('admin', () => sincronizarEntrenadorSesionPlanificadaHoy(horarioId, false))
    ).resolves.toBeUndefined()
  })
})

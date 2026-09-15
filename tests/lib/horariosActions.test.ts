import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { crearHorario, guardarHorario, borrarHorario, dividirHorario } from '@/app/admin/horarios/actions'
import {
  comprobarReasignacionSesionPlanificadaHoy,
  sincronizarEntrenadorSesionPlanificadaHoy,
} from '@/lib/actions/horarios'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Regresión de la techdebt #154 (119.6, mismo patrón que #151/#152/#153,
// tests/lib/equiposActions.test.ts): `horarios_planificados` solo estaba
// protegida (para la vista plana) por la policy RLS "Solo admin gestiona
// horarios". Al migrar admin/horarios/actions.ts a lib/db/ esa protección
// desaparece del todo (ya era irreal para el resto de escritores desde la
// #152) — este test cubre el chequeo de rol explícito de las 3 funciones.
//
// Además cubre un cambio de comportamiento propio de esta migración:
// comprobar_reasignacion_sesion_planificada_hoy()/
// sincronizar_entrenador_sesion_planificada_hoy() son SECURITY DEFINER y ya
// comprobaban es_admin() internamente, pero con supabase.rpc() esa excepción
// nunca llegaba a JS (solo `{error}`, ignorado, `data ?? []`). Invocadas por
// SQL directo sí lanzan — lib/actions/horarios.ts debe seguir devolviendo el
// mismo no-op silencioso de siempre, no reventar la Server Action.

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

describe('crearHorario / guardarHorario / borrarHorario (vista plana)', () => {
  it('un admin puede crear, editar y borrar un horario planificado', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')

    const creado = await accionComo('admin', () =>
      crearHorario({ equipoId, canchaId, diaSemana: 2, horaInicio: '18:00', entrenadorId: idPrincipal })
    )
    expect(creado).toEqual({ ok: true })

    const { data: horario } = await admin
      .from('horarios_planificados')
      .select('id')
      .eq('equipo_id', equipoId)
      .single()
    expect(horario).toBeTruthy()

    const editado = await accionComo('admin', () =>
      guardarHorario(horario!.id, { equipoId, canchaId, diaSemana: 3, horaInicio: '19:00', entrenadorId: idSecundario })
    )
    expect(editado).toEqual({ ok: true })

    const { data: filaEditada } = await admin
      .from('horarios_planificados')
      .select('dia_semana, entrenador_habitual_id')
      .eq('id', horario!.id)
      .single()
    expect(filaEditada?.dia_semana).toBe(3)
    expect(filaEditada?.entrenador_habitual_id).toBe(idSecundario)

    const borrado = await accionComo('admin', () => borrarHorario(horario!.id))
    expect(borrado).toEqual({ ok: true })
  })

  it('un entrenador (no admin) NO puede crear, editar ni borrar un horario planificado', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId, idPrincipal)

    const creado = await accionComo('entrenadorPrincipal', () =>
      crearHorario({ equipoId, canchaId, diaSemana: 4, horaInicio: '20:00', entrenadorId: idPrincipal })
    )
    expect(creado.ok).toBe(false)
    if (!creado.ok) expect(creado.error).toMatch(/administrador/i)

    const editado = await accionComo('entrenadorPrincipal', () =>
      guardarHorario(horarioId, { equipoId, canchaId, diaSemana: 5, horaInicio: '21:00', entrenadorId: idPrincipal })
    )
    expect(editado.ok).toBe(false)
    if (!editado.ok) expect(editado.error).toMatch(/administrador/i)

    const borrado = await accionComo('entrenadorPrincipal', () => borrarHorario(horarioId))
    expect(borrado.ok).toBe(false)
    if (!borrado.ok) expect(borrado.error).toMatch(/administrador/i)

    const { data: sigueAhi } = await admin.from('horarios_planificados').select('id').eq('id', horarioId).maybeSingle()
    expect(sigueAhi).toBeTruthy()
  })
})

describe('crearHorario / guardarHorario bloqueados por disponibilidad (issue #260)', () => {
  async function crearCanchaNoDisponibleDePrueba(): Promise<string> {
    const pabellonId = randomUUID()
    const canchaId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    await admin.from('canchas').insert({
      id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}`, disponible: false,
    })
    limpieza.pabellon(pabellonId)
    return canchaId
  }

  it('crearHorario se bloquea si la cancha no está disponible', async () => {
    const canchaId = await crearCanchaNoDisponibleDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')

    const creado = await accionComo('admin', () =>
      crearHorario({ equipoId, canchaId, diaSemana: 2, horaInicio: '18:00', entrenadorId: idPrincipal })
    )
    expect(creado.ok).toBe(false)
    if (!creado.ok) expect(creado.error).toMatch(/no está disponible/i)

    const { data: sinCrear } = await admin.from('horarios_planificados').select('id').eq('equipo_id', equipoId).maybeSingle()
    expect(sinCrear).toBeNull()
  })

  it('guardarHorario se bloquea si se mueve el horario a una cancha no disponible', async () => {
    const canchaOrigen = await crearCanchaDePrueba()
    const canchaDestino = await crearCanchaNoDisponibleDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const horarioId = await crearHorarioDePrueba(equipoId, canchaOrigen, idPrincipal)

    const editado = await accionComo('admin', () =>
      guardarHorario(horarioId, { equipoId, canchaId: canchaDestino, diaSemana: 3, horaInicio: '19:00', entrenadorId: idPrincipal })
    )
    expect(editado.ok).toBe(false)
    if (!editado.ok) expect(editado.error).toMatch(/no está disponible/i)

    const { data: filaSinCambiar } = await admin.from('horarios_planificados').select('cancha_id').eq('id', horarioId).single()
    expect(filaSinCambiar?.cancha_id).toBe(canchaOrigen)
  })
})

describe('fusión de canchas (issue #259)', () => {
  it('crearHorario con fusionarConId enlaza el nuevo horario y su pareja en ambos sentidos', async () => {
    const canchaId = await crearCanchaDePrueba()
    const canchaPareja = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const parejaId = await crearHorarioDePrueba(equipoId, canchaPareja, idPrincipal)

    const creado = await accionComo('admin', () =>
      crearHorario({
        equipoId,
        canchaId,
        diaSemana: 2,
        horaInicio: '18:00',
        entrenadorId: idPrincipal,
        fusionarConId: parejaId,
      })
    )
    expect(creado).toEqual({ ok: true })

    const { data: nuevo } = await admin
      .from('horarios_planificados')
      .select('id, fusionado_con_id')
      .eq('equipo_id', equipoId)
      .eq('cancha_id', canchaId)
      .single()
    expect(nuevo?.fusionado_con_id).toBe(parejaId)

    const { data: pareja } = await admin
      .from('horarios_planificados')
      .select('fusionado_con_id')
      .eq('id', parejaId)
      .single()
    expect(pareja?.fusionado_con_id).toBe(nuevo!.id)
  })

  it('guardarHorario con una pareja de fusión distinta rompe el enlace anterior y crea el nuevo', async () => {
    const canchaId = await crearCanchaDePrueba()
    const canchaParejaVieja = await crearCanchaDePrueba()
    const canchaParejaNueva = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const parejaViejaId = await crearHorarioDePrueba(equipoId, canchaParejaVieja, idPrincipal)
    const parejaNuevaId = await crearHorarioDePrueba(equipoId, canchaParejaNueva, idPrincipal)
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId, idPrincipal)

    await admin.from('horarios_planificados').update({ fusionado_con_id: parejaViejaId }).eq('id', horarioId)
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioId }).eq('id', parejaViejaId)

    const editado = await accionComo('admin', () =>
      guardarHorario(horarioId, {
        equipoId,
        canchaId,
        diaSemana: 2,
        horaInicio: '18:00',
        entrenadorId: idPrincipal,
        fusionarConId: parejaNuevaId,
      })
    )
    expect(editado).toEqual({ ok: true })

    const { data: fila } = await admin
      .from('horarios_planificados')
      .select('fusionado_con_id')
      .eq('id', horarioId)
      .single()
    expect(fila?.fusionado_con_id).toBe(parejaNuevaId)

    const { data: parejaVieja } = await admin
      .from('horarios_planificados')
      .select('fusionado_con_id')
      .eq('id', parejaViejaId)
      .single()
    expect(parejaVieja?.fusionado_con_id).toBeNull()

    const { data: parejaNueva } = await admin
      .from('horarios_planificados')
      .select('fusionado_con_id')
      .eq('id', parejaNuevaId)
      .single()
    expect(parejaNueva?.fusionado_con_id).toBe(horarioId)
  })

  it('guardarHorario con fusionarConId null limpia una fusión existente en ambos lados', async () => {
    const canchaId = await crearCanchaDePrueba()
    const canchaPareja = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const parejaId = await crearHorarioDePrueba(equipoId, canchaPareja, idPrincipal)
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId, idPrincipal)

    await admin.from('horarios_planificados').update({ fusionado_con_id: parejaId }).eq('id', horarioId)
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioId }).eq('id', parejaId)

    const editado = await accionComo('admin', () =>
      guardarHorario(horarioId, {
        equipoId,
        canchaId,
        diaSemana: 2,
        horaInicio: '18:00',
        entrenadorId: idPrincipal,
        fusionarConId: null,
      })
    )
    expect(editado).toEqual({ ok: true })

    const { data: fila } = await admin
      .from('horarios_planificados')
      .select('fusionado_con_id')
      .eq('id', horarioId)
      .single()
    expect(fila?.fusionado_con_id).toBeNull()

    const { data: pareja } = await admin
      .from('horarios_planificados')
      .select('fusionado_con_id')
      .eq('id', parejaId)
      .single()
    expect(pareja?.fusionado_con_id).toBeNull()
  })

  it('borrarHorario de un horario fusionado limpia el enlace del lado contrario (ON DELETE SET NULL)', async () => {
    const canchaId = await crearCanchaDePrueba()
    const canchaPareja = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const parejaId = await crearHorarioDePrueba(equipoId, canchaPareja, idPrincipal)
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId, idPrincipal)

    await admin.from('horarios_planificados').update({ fusionado_con_id: parejaId }).eq('id', horarioId)
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioId }).eq('id', parejaId)

    const borrado = await accionComo('admin', () => borrarHorario(horarioId))
    expect(borrado).toEqual({ ok: true })

    const { data: pareja } = await admin
      .from('horarios_planificados')
      .select('fusionado_con_id')
      .eq('id', parejaId)
      .single()
    expect(pareja?.fusionado_con_id).toBeNull()
  })

  it('issue #261: crearHorario con fusionarConId escribe el entrenador resuelto también en la pareja', async () => {
    const canchaId = await crearCanchaDePrueba()
    const canchaPareja = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    // La pareja lleva un entrenador distinto del que se va a resolver.
    const parejaId = await crearHorarioDePrueba(equipoId, canchaPareja, idSecundario)

    const creado = await accionComo('admin', () =>
      crearHorario({
        equipoId,
        canchaId,
        diaSemana: 2,
        horaInicio: '18:00',
        entrenadorId: idPrincipal,
        fusionarConId: parejaId,
      })
    )
    expect(creado).toEqual({ ok: true })

    const { data: nuevo } = await admin
      .from('horarios_planificados')
      .select('entrenador_habitual_id')
      .eq('equipo_id', equipoId)
      .eq('cancha_id', canchaId)
      .single()
    expect(nuevo?.entrenador_habitual_id).toBe(idPrincipal)

    const { data: pareja } = await admin
      .from('horarios_planificados')
      .select('entrenador_habitual_id')
      .eq('id', parejaId)
      .single()
    expect(pareja?.entrenador_habitual_id).toBe(idPrincipal)
  })

  it('issue #261: guardarHorario de un horario ya fusionado propaga el cambio de entrenador a la pareja sin desfusionar', async () => {
    const canchaId = await crearCanchaDePrueba()
    const canchaPareja = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const parejaId = await crearHorarioDePrueba(equipoId, canchaPareja, idPrincipal)
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId, idPrincipal)

    await admin.from('horarios_planificados').update({ fusionado_con_id: parejaId }).eq('id', horarioId)
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioId }).eq('id', parejaId)

    const editado = await accionComo('admin', () =>
      guardarHorario(horarioId, {
        equipoId,
        canchaId,
        diaSemana: 2,
        horaInicio: '18:00',
        entrenadorId: idSecundario,
        fusionarConId: parejaId,
      })
    )
    expect(editado).toEqual({ ok: true })

    const { data: fila } = await admin
      .from('horarios_planificados')
      .select('entrenador_habitual_id, fusionado_con_id')
      .eq('id', horarioId)
      .single()
    expect(fila?.entrenador_habitual_id).toBe(idSecundario)
    expect(fila?.fusionado_con_id).toBe(parejaId)

    const { data: pareja } = await admin
      .from('horarios_planificados')
      .select('entrenador_habitual_id, fusionado_con_id')
      .eq('id', parejaId)
      .single()
    expect(pareja?.entrenador_habitual_id).toBe(idSecundario)
    expect(pareja?.fusionado_con_id).toBe(horarioId)
  })

  it('issue #261: dividirHorario deshace la fusión en ambos lados sin tocar el entrenador de ninguno', async () => {
    const canchaId = await crearCanchaDePrueba()
    const canchaPareja = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const parejaId = await crearHorarioDePrueba(equipoId, canchaPareja, idPrincipal)
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId, idPrincipal)

    await admin.from('horarios_planificados').update({ fusionado_con_id: parejaId }).eq('id', horarioId)
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioId }).eq('id', parejaId)

    const dividido = await accionComo('admin', () => dividirHorario(horarioId))
    expect(dividido).toEqual({ ok: true })

    const { data: fila } = await admin
      .from('horarios_planificados')
      .select('fusionado_con_id, entrenador_habitual_id')
      .eq('id', horarioId)
      .single()
    expect(fila?.fusionado_con_id).toBeNull()
    expect(fila?.entrenador_habitual_id).toBe(idPrincipal)

    const { data: pareja } = await admin
      .from('horarios_planificados')
      .select('fusionado_con_id, entrenador_habitual_id')
      .eq('id', parejaId)
      .single()
    expect(pareja?.fusionado_con_id).toBeNull()
    expect(pareja?.entrenador_habitual_id).toBe(idPrincipal)
  })

  it('un entrenador (no admin) NO puede dividir una fusión', async () => {
    const canchaId = await crearCanchaDePrueba()
    const canchaPareja = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const parejaId = await crearHorarioDePrueba(equipoId, canchaPareja, idPrincipal)
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId, idPrincipal)

    await admin.from('horarios_planificados').update({ fusionado_con_id: parejaId }).eq('id', horarioId)
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioId }).eq('id', parejaId)

    const dividido = await accionComo('entrenadorPrincipal', () => dividirHorario(horarioId))
    expect(dividido.ok).toBe(false)
    if (!dividido.ok) expect(dividido.error).toMatch(/administrador/i)

    const { data: fila } = await admin.from('horarios_planificados').select('fusionado_con_id').eq('id', horarioId).single()
    expect(fila?.fusionado_con_id).toBe(parejaId)
  })
})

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

import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, vi } from 'vitest'

// Bugfix #887: cuenta los avisos por email de las incidencias de balones sin enviarlos.
vi.mock('@/lib/notificarIncidencia', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notificarIncidencia')>()),
  notificarIncidencia: vi.fn().mockResolvedValue(undefined),
}))

import {
  actualizarBalonesRecibidos,
  actualizarBalonesPerdidos,
  guardarNotaHorario,
  finalizarSesion,
  reasignarSesion,
  cancelarEntrenamientoSesion,
  deshacerCancelacionSesion,
  type ContextoEmailSesion,
} from '@/app/entrenador/sesion/[id]/actions'
import { accionComo } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conCampos, leerIncidencias } from '../setup/incidenciasDePrueba'
import { notificarIncidencia } from '@/lib/notificarIncidencia'
import { ERROR_CONTADOR_BALONES } from '@/lib/pabellones/tiposBalon'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Regresión de la techdebt #171 (pendiente desde la #155/119.7): estas
// funciones hacían UPDATE directo sobre `sesiones`, protegido solo por la
// policy RLS "Solo quien lleva la sesión ahora mismo puede editarla"
// (entrenador_real_id = auth.uid() OR es_admin()). Al migrar a lib/db/
// (conexión "postgres", exenta de RLS) esa protección desaparece si no se
// replica a mano — este test cubre que se sigue exigiendo exactamente igual
// (incluida la distinción entre "asignado" y "real", más estricta que la de
// las RPCs de cancelar/reasignar), y que el camino feliz sigue funcionando.

const CONTEXTO: ContextoEmailSesion = {
  equipoNombre: 'Equipo de prueba',
  pabellonNombre: 'Pabellón de prueba',
  canchaNombre: 'Cancha de prueba',
  fechaHora: '2026-06-20T10:00:00.000Z',
  duracionMinutos: 90,
}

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

// Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
// duracion_minutos viven ahora en eventos, no en sesiones.
async function crearSesionDePrueba(datos: {
  equipoId: string
  canchaId: string
  entrenadorAsignadoId: string
  entrenadorRealId: string
}): Promise<string> {
  const { data: evento, error: errorEvento } = await admin
    .from('eventos')
    .insert({
      tipo: 'entrenamiento',
      equipo_id: datos.equipoId,
      cancha_id: datos.canchaId,
      // Relativa a "ahora" (no una fecha fija): una fecha fija en el pasado
      // acaba entrando, tarde o temprano, en la ventana de más de 60 min de
      // cerrarSesionesVencidas() (issue #32), que la cerraría en mitad de
      // este test si corre en paralelo con tests/lib/cerrarSesionesVencidas.test.ts.
      fecha_hora: new Date(Date.now() + 60 * 60_000).toISOString(),
      duracion_minutos: 90,
    })
    .select('id')
    .single()
  if (errorEvento || !evento) throw new Error(`No se pudo crear el evento de prueba: ${errorEvento?.message}`)

  const { data, error } = await admin
    .from('sesiones')
    .insert({
      evento_id: evento.id,
      entrenador_asignado_id: datos.entrenadorAsignadoId,
      entrenador_real_id: datos.entrenadorRealId,
      estado: 'pendiente',
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la sesión de prueba: ${error?.message}`)
  return data.id as string
}

describe('actualizarBalonesRecibidos', () => {
  it('el entrenador que lleva la sesión (entrenador_real) puede actualizar los balones', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idPrincipal,
    })

    const resultado = await accionComo('entrenadorPrincipal', () => actualizarBalonesRecibidos(sesionId, 5, true))
    expect(resultado).toEqual({ ok: true })

    const { data } = await admin
      .from('sesiones')
      .select('balones_recibidos, balones_recibidos_confirmado, estado')
      .eq('id', sesionId)
      .single()
    expect(data?.balones_recibidos).toBe(5)
    expect(data?.balones_recibidos_confirmado).toBe(true)
    expect(data?.estado).toBe('en_curso')
  })

  it('el entrenador asignado que NO es quien lleva la sesión ahora mismo (entrenador_real distinto) NO puede actualizar los balones', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idSecundario,
    })

    const resultado = await accionComo('entrenadorPrincipal', () => actualizarBalonesRecibidos(sesionId, 5, false))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/permiso/i)

    const { data } = await admin.from('sesiones').select('balones_recibidos').eq('id', sesionId).single()
    expect(data?.balones_recibidos).toBeNull()
  })

  it('un admin puede actualizar los balones aunque no lleve la sesión', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idPrincipal,
    })

    const resultado = await accionComo('admin', () => actualizarBalonesRecibidos(sesionId, 3, false))
    expect(resultado).toEqual({ ok: true })
  })

  it('sin sesión de usuario devuelve "No autenticado" sin llegar a tocar la fila', async () => {
    const resultado = await almacenCookiePeticion.run('', () => actualizarBalonesRecibidos(randomUUID(), 1, false))
    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
  })
})

describe('actualizarBalonesPerdidos / guardarNotaHorario / finalizarSesion — misma protección', () => {
  it('actualizarBalonesPerdidos: entrenador_real puede, un entrenador ajeno no', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idPrincipal,
    })

    const ajeno = await accionComo('entrenadorAjeno', () => actualizarBalonesPerdidos(sesionId, 2, false))
    expect(ajeno.ok).toBe(false)

    const propio = await accionComo('entrenadorPrincipal', () => actualizarBalonesPerdidos(sesionId, 2, false))
    expect(propio).toEqual({ ok: true })

    const { data } = await admin.from('sesiones').select('balones_perdidos').eq('id', sesionId).single()
    expect(data?.balones_perdidos).toBe(2)
  })

  it('guardarNotaHorario: entrenador_real puede, un entrenador ajeno no', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idPrincipal,
    })

    const ajeno = await accionComo('entrenadorAjeno', () => guardarNotaHorario(sesionId, 'nota intrusa'))
    expect(ajeno.ok).toBe(false)

    const propio = await accionComo('entrenadorPrincipal', () => guardarNotaHorario(sesionId, ' nota real '))
    expect(propio).toEqual({ ok: true })

    const { data } = await admin.from('sesiones').select('nota_horario_real').eq('id', sesionId).single()
    expect(data?.nota_horario_real).toBe('nota real')
  })

  it('finalizarSesion: entrenador_real puede, un entrenador ajeno no', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idPrincipal,
    })

    const ajeno = await accionComo('entrenadorAjeno', () => finalizarSesion(sesionId))
    expect(ajeno.ok).toBe(false)

    const propio = await accionComo('entrenadorPrincipal', () => finalizarSesion(sesionId))
    expect(propio).toEqual({ ok: true })

    const { data } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(data?.estado).toBe('finalizada')
  })
})

describe('incidencia de los balones que faltaban al iniciar (bugfix #887)', () => {
  async function incidenciasDeSesion(sesionId: string) {
    return conCampos(await leerIncidencias({ sesionId }), 'id', 'origen_balones', 'balones_faltantes', 'estado')
  }

  it('corregir el contador (−, +, −) no crea incidencias ni avisos; al finalizar, una sola con el recuento final', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { error } = await admin.from('canchas_balones').insert({ cancha_id: canchaId, tipo_balon: 'v4000', cantidad: 10 })
    if (error) throw error
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idPrincipal,
    })
    vi.mocked(notificarIncidencia).mockClear()

    for (const valor of [9, 10, 9, 8]) {
      expect(await accionComo('entrenadorPrincipal', () => actualizarBalonesRecibidos(sesionId, valor, valor === 9))).toEqual({ ok: true })
    }
    expect(await incidenciasDeSesion(sesionId)).toEqual([])
    expect(notificarIncidencia).not.toHaveBeenCalled()

    expect(await accionComo('entrenadorPrincipal', () => finalizarSesion(sesionId))).toEqual({ ok: true })
    const incidencias = await incidenciasDeSesion(sesionId)
    expect(incidencias).toHaveLength(1)
    expect(incidencias[0]).toMatchObject({ origen_balones: 'inicio', balones_faltantes: 2, estado: 'abierta' })
    expect(notificarIncidencia).toHaveBeenCalledTimes(1)
    expect(notificarIncidencia).toHaveBeenCalledWith(incidencias[0].id)
  })

  it('sin recuento del entrenador, finalizar no abre la incidencia de inicio', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const { error } = await admin.from('canchas_balones').insert({ cancha_id: canchaId, tipo_balon: 'v4000', cantidad: 10 })
    if (error) throw error
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idPrincipal,
    })

    expect(await accionComo('entrenadorPrincipal', () => finalizarSesion(sesionId))).toEqual({ ok: true })
    expect(await incidenciasDeSesion(sesionId)).toEqual([])
  })
})

describe('reasignarSesion', () => {
  it('el entrenador principal del equipo puede reasignar la sesión a otro entrenador', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idPrincipal,
    })

    const resultado = await accionComo('entrenadorPrincipal', () => reasignarSesion(sesionId, idSecundario))
    expect(resultado).toEqual({ ok: true })

    const { data } = await admin.from('sesiones').select('entrenador_real_id').eq('id', sesionId).single()
    expect(data?.entrenador_real_id).toBe(idSecundario)
  })

  it('un entrenador ajeno NO puede reasignar la sesión', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idPrincipal,
    })

    const resultado = await accionComo('entrenadorAjeno', () => reasignarSesion(sesionId, idPrincipal))
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/permiso/i)
  })
})

describe('cancelarEntrenamientoSesion / deshacerCancelacionSesion', () => {
  it('el entrenador que lleva la sesión puede cancelarla y deshacer la cancelación', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idPrincipal,
    })

    const cancelado = await accionComo('entrenadorPrincipal', () =>
      cancelarEntrenamientoSesion(sesionId, 'ausencia_entrenador', CONTEXTO)
    )
    expect(cancelado).toEqual({ ok: true })

    const { data: trasCancelar } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(trasCancelar?.estado).toBe('cancelada')

    const deshecho = await accionComo('entrenadorPrincipal', () =>
      deshacerCancelacionSesion(sesionId, 'ya_no_aplica_motivo', CONTEXTO)
    )
    expect(deshecho).toEqual({ ok: true })

    const { data: trasDeshacer } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(trasDeshacer?.estado).toBe('pendiente')
  })

  it('un entrenador ajeno NO puede cancelar la sesión', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba({
      equipoId,
      canchaId,
      entrenadorAsignadoId: idPrincipal,
      entrenadorRealId: idPrincipal,
    })

    const resultado = await accionComo('entrenadorAjeno', () =>
      cancelarEntrenamientoSesion(sesionId, 'otros', CONTEXTO)
    )
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/permiso/i)

    const { data } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(data?.estado).toBe('pendiente')
  })
})

// Techdebt #893: lo que llega a una Server Action es lo que mande el
// navegador, no lo que dicen sus tipos.
describe('valores y pareja recibidos del cliente (techdebt #893)', () => {
  async function sesionPropia(): Promise<string> {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    return crearSesionDePrueba({ equipoId, canchaId, entrenadorAsignadoId: idPrincipal, entrenadorRealId: idPrincipal })
  }

  it('los contadores de balones rechazan negativos, decimales, NaN y valores por encima del tope', async () => {
    const sesionId = await sesionPropia()

    for (const valor of [-5, 1.5, Number.NaN, 1000]) {
      const recibidos = await accionComo('entrenadorPrincipal', () => actualizarBalonesRecibidos(sesionId, valor, false))
      expect(recibidos).toEqual({ ok: false, error: ERROR_CONTADOR_BALONES })
      const perdidos = await accionComo('entrenadorPrincipal', () => actualizarBalonesPerdidos(sesionId, valor, false))
      expect(perdidos).toEqual({ ok: false, error: ERROR_CONTADOR_BALONES })
    }

    const { data } = await admin.from('sesiones').select('balones_recibidos, balones_perdidos').eq('id', sesionId).single()
    expect(data?.balones_recibidos).toBeNull()
    expect(data?.balones_perdidos ?? 0).toBe(0)
  })

  it('una «pareja» ajena enviada por el cliente se ignora al finalizar', async () => {
    const sesionId = await sesionPropia()
    const idAjeno = await idPerfilPorEmail('ajeno@test.local')
    const canchaAjena = await crearCanchaDePrueba()
    const equipoAjeno = await crearEquipoDePrueba(idAjeno)
    const sesionAjenaId = await crearSesionDePrueba({
      equipoId: equipoAjeno,
      canchaId: canchaAjena,
      entrenadorAsignadoId: idAjeno,
      entrenadorRealId: idAjeno,
    })

    // Llamada con un argumento de más, como podría hacerla un navegador manipulado.
    const finalizarConPareja = finalizarSesion as (...args: unknown[]) => ReturnType<typeof finalizarSesion>
    expect(await accionComo('entrenadorPrincipal', () => finalizarConPareja(sesionId, null, sesionAjenaId))).toEqual({ ok: true })

    const { data } = await admin.from('sesiones').select('estado').eq('id', sesionAjenaId).single()
    expect(data?.estado).toBe('pendiente')
  })

  it('finalizar un entrenamiento fusionado finaliza también su pareja, calculada en el servidor', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const fechaHora = new Date(Date.now() + 60 * 60_000)
    // Día de la semana distinto del de hoy: así ninguna generación perezosa
    // de sesiones (asegurarSesionesDeHoy de otros tests) toca estos horarios.
    const diaSemana = (fechaHora.getDay() + 3) % 7
    const horarioIds: string[] = []
    const sesionIds: string[] = []
    for (let i = 0; i < 2; i++) {
      const canchaId = await crearCanchaDePrueba()
      const { data: horario, error } = await admin
        .from('horarios_planificados')
        .insert({ equipo_id: equipoId, cancha_id: canchaId, dia_semana: diaSemana, hora_inicio: '10:00', entrenador_habitual_id: idPrincipal })
        .select('id')
        .single()
      if (error || !horario) throw new Error(`No se pudo crear el horario de prueba: ${error?.message}`)
      horarioIds.push(horario.id as string)
      const { data: evento } = await admin
        .from('eventos')
        .insert({ tipo: 'entrenamiento', equipo_id: equipoId, cancha_id: canchaId, fecha_hora: fechaHora.toISOString(), duracion_minutos: 90, horario_planificado_id: horario.id })
        .select('id')
        .single()
      const { data: sesion } = await admin
        .from('sesiones')
        .insert({ evento_id: evento?.id, entrenador_asignado_id: idPrincipal, entrenador_real_id: idPrincipal, estado: 'pendiente' })
        .select('id')
        .single()
      sesionIds.push(sesion?.id as string)
    }
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioIds[1] }).eq('id', horarioIds[0])
    await admin.from('horarios_planificados').update({ fusionado_con_id: horarioIds[0] }).eq('id', horarioIds[1])

    expect(await accionComo('entrenadorPrincipal', () => finalizarSesion(sesionIds[0]))).toEqual({ ok: true })

    const { data } = await admin.from('sesiones').select('estado').in('id', sesionIds)
    expect(data?.map((s) => s.estado)).toEqual(['finalizada', 'finalizada'])
  })
})

import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { cancelarCuadrante, deshacerCancelacionCuadrante, type ContextoEmailCuadrante } from '@/app/entrenador/cuadrante/actions'
import { accionComo } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { fechaHoyEnZonaClub, sumarDias, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Regresión de la techdebt #155 (119.7, mismo patrón que #151/#152/#153/#154):
// cancelar_entrenamiento()/cancelar_ocurrencia_horario()/
// deshacer_cancelacion_entrenamiento()/deshacer_cancelacion_ocurrencia() son
// SECURITY DEFINER y ya comprueban permisos internamente (a diferencia de
// equipos/horarios/pabellones en las sub-issues anteriores, aquí no hace
// falta ningún chequeo de rol explícito nuevo) — este test cubre que, tras
// pasar de supabase.rpc() a SQL directo vía lib/db/conTransaccion(), la
// excepción de permiso sigue llegando igual como {ok:false, error} en vez de
// reventar la Server Action, y que el camino feliz (admin y entrenador con
// permiso) sigue funcionando.

const CONTEXTO: ContextoEmailCuadrante = {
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
async function crearSesionDePrueba(equipoId: string, canchaId: string, entrenadorId: string): Promise<string> {
  const { data: evento, error: errorEvento } = await admin
    .from('eventos')
    .insert({
      tipo: 'entrenamiento',
      equipo_id: equipoId,
      cancha_id: canchaId,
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
      entrenador_asignado_id: entrenadorId,
      entrenador_real_id: entrenadorId,
      estado: 'pendiente',
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la sesión de prueba: ${error?.message}`)
  return data.id as string
}

async function crearHorarioDePrueba(equipoId: string, canchaId: string): Promise<string> {
  const { data, error } = await admin
    .from('horarios_planificados')
    .insert({ equipo_id: equipoId, cancha_id: canchaId, dia_semana: 3, hora_inicio: '17:00', vigente_desde: '2026-01-01' })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el horario de prueba: ${error?.message}`)
  return data.id as string
}

describe('cancelarCuadrante / deshacerCancelacionCuadrante — modo sesion', () => {
  it('el entrenador principal del equipo puede cancelar y deshacer su propia sesión', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba(equipoId, canchaId, idPrincipal)

    const cancelado = await accionComo('entrenadorPrincipal', () =>
      cancelarCuadrante({ modo: 'sesion', sesionId }, 'ausencia_entrenador', CONTEXTO)
    )
    expect(cancelado).toEqual({ ok: true })

    const { data: trasCancelar } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(trasCancelar?.estado).toBe('cancelada')

    const deshecho = await accionComo('entrenadorPrincipal', () =>
      deshacerCancelacionCuadrante({ modo: 'sesion', sesionId }, 'ya_no_aplica_motivo', CONTEXTO)
    )
    expect(deshecho).toEqual({ ok: true })

    const { data: trasDeshacer } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(trasDeshacer?.estado).toBe('pendiente')
  })

  it('un entrenador ajeno al equipo NO puede cancelar la sesión', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const sesionId = await crearSesionDePrueba(equipoId, canchaId, idPrincipal)

    const resultado = await accionComo('entrenadorAjeno', () =>
      cancelarCuadrante({ modo: 'sesion', sesionId }, 'otros', CONTEXTO)
    )
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/permiso/i)

    const { data: sigueIgual } = await admin.from('sesiones').select('estado').eq('id', sesionId).single()
    expect(sigueIgual?.estado).toBe('pendiente')
  })

  it('sin sesión de usuario devuelve "No autenticado" sin llegar a invocar la RPC', async () => {
    const resultado = await almacenCookiePeticion.run('', () =>
      cancelarCuadrante({ modo: 'sesion', sesionId: randomUUID() }, 'motivo', CONTEXTO)
    )
    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
  })
})

/** Bugfix #146: un entrenamiento terminado ya no se puede cancelar ni
 *  deshacer su cancelación, así que las fechas de prueba tienen que ser
 *  futuras (relativas a hoy), no fijas. Devuelve el día de la semana
 *  `diaSemana` (0-6) de dentro de entre 1 y 2 semanas. */
function fechaFutura(diaSemana: number): string {
  const desde = sumarDias(fechaHoyEnZonaClub(zona).fechaISO, 7)
  const dia = new Date(`${desde}T12:00:00Z`).getUTCDay()
  return sumarDias(desde, (diaSemana - dia + 7) % 7)
}

describe('cancelarCuadrante / deshacerCancelacionCuadrante — modo ocurrencia', () => {
  it('un admin puede cancelar y deshacer una ocurrencia futura de un horario planificado', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId)
    const fecha = fechaFutura(3) // miércoles, como el horario de prueba

    const cancelado = await accionComo('admin', () =>
      cancelarCuadrante({ modo: 'ocurrencia', horarioId, fecha }, 'problema_pabellon', CONTEXTO)
    )
    expect(cancelado).toEqual({ ok: true })

    const { data: ocurrencia } = await admin
      .from('horarios_ocurrencias_canceladas')
      .select('motivo')
      .eq('horario_planificado_id', horarioId)
      .eq('fecha', fecha)
      .maybeSingle()
    expect(ocurrencia?.motivo).toBe('problema_pabellon')

    const deshecho = await accionComo('admin', () =>
      deshacerCancelacionCuadrante({ modo: 'ocurrencia', horarioId, fecha }, 'cancelado_por_error', CONTEXTO)
    )
    expect(deshecho).toEqual({ ok: true })

    const { data: sigueCancelada } = await admin
      .from('horarios_ocurrencias_canceladas')
      .select('id')
      .eq('horario_planificado_id', horarioId)
      .eq('fecha', fecha)
      .maybeSingle()
    expect(sigueCancelada).toBeNull()
  })

  it('un entrenador sin relación con el equipo NO puede cancelar la ocurrencia', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const horarioId = await crearHorarioDePrueba(equipoId, canchaId)
    const fecha = sumarDias(fechaFutura(3), 7)

    const resultado = await accionComo('entrenadorAjeno', () =>
      cancelarCuadrante({ modo: 'ocurrencia', horarioId, fecha }, 'otros', CONTEXTO)
    )
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/permiso/i)

    const { data: sigueIgual } = await admin
      .from('horarios_ocurrencias_canceladas')
      .select('id')
      .eq('horario_planificado_id', horarioId)
      .eq('fecha', fecha)
      .maybeSingle()
    expect(sigueIgual).toBeNull()
  })
})

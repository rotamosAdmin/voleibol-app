import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import {
  cargarDatosEntrenamientoPuntual,
  comprobarConflictoHorarioPuntual,
  crearEntrenamientoPuntual,
} from '@/app/entrenador/puntual/actions'
import { crearSesion } from '@/lib/auth/sesion'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { accionComo, construirCookieSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { obtenerDuracionEntrenamientoClub } from '@/lib/club'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Regresión de la techdebt #171 (pendiente desde la #155/119.7).

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  limpieza.pabellon(pabellonId)
  return canchaId
}

async function crearEquipoDePrueba(entrenadorPrincipalId?: string): Promise<string> {
  const id = randomUUID()
  const { error } = await admin
    .from('equipos')
    .insert({ id, nombre: `Equipo de prueba ${id}`, entrenador_principal_id: entrenadorPrincipalId ?? null })
  if (error) throw error
  return limpieza.equipo(id)
}

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return data.id as string
}

describe('cargarDatosEntrenamientoPuntual', () => {
  it('sin sesión de usuario devuelve todo vacío', async () => {
    const resultado = await almacenCookiePeticion.run('', () => cargarDatosEntrenamientoPuntual())
    expect(resultado).toEqual({ misEquipos: [], todosLosEquipos: [], pabellones: [], duracionPorDefectoMinutos: 90 })
  })

  it('devuelve todos los equipos, los pabellones con sus canchas, y "mis equipos" según los horarios habituales', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    await admin.from('horarios_planificados').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: 3,
      hora_inicio: '17:00',
      entrenador_habitual_id: idPrincipal,
      vigente_desde: '2020-01-01',
    })

    const resultado = await accionComo('entrenadorPrincipal', () => cargarDatosEntrenamientoPuntual())

    expect(resultado.misEquipos.some((e) => e.id === equipoId)).toBe(true)
    expect(resultado.todosLosEquipos.some((e) => e.id === equipoId)).toBe(true)
    const pabellonConNuestraCancha = resultado.pabellones.find((p) => p.canchas.some((c) => c.id === canchaId))
    expect(pabellonConNuestraCancha).toBeTruthy()
    // Feature #674: la duración por defecto del club (Ajustes › General).
    expect(resultado.duracionPorDefectoMinutos).toBe(await obtenerDuracionEntrenamientoClub())
  })
})

describe('comprobarConflictoHorarioPuntual', () => {
  it('sin ninguna sesión solapada, no devuelve conflictos', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)

    const resultado = await accionComo('entrenadorPrincipal', () =>
      comprobarConflictoHorarioPuntual(canchaId, '2026-06-20T10:00:00.000Z', 90, equipoId)
    )
    expect(resultado).toEqual({ ok: true, conflictos: [] })
  })

  it('detecta el conflicto con una sesión ya existente en la misma cancha y horario, con motivo "cancha"', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const otroEquipoId = await crearEquipoDePrueba()
    // Relativa a "ahora" (no una fecha fija): una fecha fija en el pasado
    // acaba entrando, tarde o temprano, en la ventana de más de 60 min de
    // cerrarSesionesVencidas() (issue #32), que la cerraría en mitad de este
    // test si corre en paralelo con tests/lib/cerrarSesionesVencidas.test.ts.
    const inicio = Date.now() + 60 * 60_000
    // Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
    // duracion_minutos viven ahora en eventos, no en sesiones.
    const { data: eventoCancha } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: otroEquipoId,
        cancha_id: canchaId,
        fecha_hora: new Date(inicio).toISOString(),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: eventoCancha!.id, estado: 'pendiente' })

    const resultado = await accionComo('entrenadorPrincipal', () =>
      comprobarConflictoHorarioPuntual(canchaId, new Date(inicio + 30 * 60_000).toISOString(), 90, equipoId)
    )
    expect(resultado.ok).toBe(true)
    if (resultado.ok) {
      expect(resultado.conflictos.length).toBeGreaterThan(0)
      expect(resultado.conflictos.every((c) => c.motivo === 'cancha')).toBe(true)
    }
  })

  it('issue #164: detecta que el propio equipo ya entrena a la vez en otra cancha, con motivo "equipo"', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const otraCanchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)
    const inicio = Date.now() + 60 * 60_000
    // Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
    // duracion_minutos viven ahora en eventos, no en sesiones.
    const { data: eventoOtraCancha } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: otraCanchaId,
        fecha_hora: new Date(inicio).toISOString(),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    await admin.from('sesiones').insert({ evento_id: eventoOtraCancha!.id, estado: 'pendiente' })

    const resultado = await accionComo('entrenadorPrincipal', () =>
      comprobarConflictoHorarioPuntual(canchaId, new Date(inicio + 30 * 60_000).toISOString(), 90, equipoId)
    )
    expect(resultado.ok).toBe(true)
    if (resultado.ok) {
      expect(resultado.conflictos.length).toBeGreaterThan(0)
      expect(resultado.conflictos.every((c) => c.motivo === 'equipo')).toBe(true)
    }
  })

  it('sin sesión de usuario devuelve "No autenticado"', async () => {
    const resultado = await almacenCookiePeticion.run('', () =>
      comprobarConflictoHorarioPuntual(randomUUID(), '2026-06-20T10:00:00.000Z', 90, randomUUID())
    )
    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
  })
})

describe('crearEntrenamientoPuntual', () => {
  it('crea la sesión asignada al propio entrenador que la crea', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)

    const resultado = await accionComo('entrenadorPrincipal', () =>
      crearEntrenamientoPuntual({
        equipoId,
        canchaId,
        fechaHora: new Date(Date.now() + 60 * 60_000).toISOString(),
        duracionMinutos: 90,
        tipoBalon: 'v4000',
      })
    )
    expect(resultado).toEqual({ ok: true })

    // Issue #325 (Fase 3, contract): equipo_id/cancha_id viven ahora en
    // eventos — se filtra vía el embed de PostgREST.
    const { data: sesion } = await admin
      .from('sesiones')
      .select('entrenador_asignado_id, entrenador_real_id, estado, eventos!inner(equipo_id, cancha_id)')
      .eq('eventos.equipo_id', equipoId)
      .eq('eventos.cancha_id', canchaId)
      .single()
    expect(sesion?.entrenador_asignado_id).toBe(idPrincipal)
    expect(sesion?.entrenador_real_id).toBe(idPrincipal)
    expect(sesion?.estado).toBe('pendiente')
  })

  it('si hay conflicto de horario, crea también la incidencia de conflicto_horario con el reportado_por correcto', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba(idPrincipal)

    // Relativa a "ahora" (no una fecha fija): una fecha fija en el pasado
    // acaba entrando, tarde o temprano, en la ventana de más de 60 min de
    // cerrarSesionesVencidas() (issue #32), que la cerraría en mitad de este
    // test si corre en paralelo con tests/lib/cerrarSesionesVencidas.test.ts.
    const inicioConflicto = Date.now() + 60 * 60_000
    // Issue #325 (Fase 3, contract): equipo_id/cancha_id/fecha_hora/
    // duracion_minutos viven ahora en eventos, no en sesiones.
    const { data: eventoExistente } = await admin
      .from('eventos')
      .insert({
        tipo: 'entrenamiento',
        equipo_id: equipoId,
        cancha_id: canchaId,
        fecha_hora: new Date(inicioConflicto).toISOString(),
        duracion_minutos: 90,
      })
      .select('id')
      .single()
    const { data: sesionExistente } = await admin
      .from('sesiones')
      .insert({ evento_id: eventoExistente!.id, estado: 'pendiente' })
      .select('id')
      .single()

    const resultado = await accionComo('entrenadorPrincipal', () =>
      crearEntrenamientoPuntual({
        equipoId,
        canchaId,
        fechaHora: new Date(inicioConflicto + 30 * 60_000).toISOString(),
        duracionMinutos: 90,
        tipoBalon: 'v4000',
      })
    )
    expect(resultado).toEqual({ ok: true })

    // Issue #325 (Fase 3, contract): cancha_id vive ahora en eventos.
    const { data: todasEnCancha } = await admin
      .from('sesiones')
      .select('id, eventos!inner(cancha_id)')
      .eq('eventos.cancha_id', canchaId)
    const nuevaSesionId = todasEnCancha!.find((s) => s.id !== sesionExistente!.id)!.id

    const { data: incidencia } = await admin
      .from('incidencias')
      .select('estado, reportado_por')
      .eq('sesion_id', nuevaSesionId)
      .eq('tipo', 'conflicto_horario')
      .maybeSingle()

    expect(incidencia?.estado).toBe('abierta')
    expect(incidencia?.reportado_por).toBe(idPrincipal)
  })

  it('sin sesión de usuario devuelve "No autenticado"', async () => {
    const resultado = await almacenCookiePeticion.run('', () =>
      crearEntrenamientoPuntual({
        equipoId: randomUUID(),
        canchaId: randomUUID(),
        fechaHora: '2026-06-20T10:00:00.000Z',
        duracionMinutos: 90,
        tipoBalon: 'v4000',
      })
    )
    expect(resultado).toEqual({ ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' })
  })

  // Issue #260: primera comprobación "dura" (bloqueante) de horario de la
  // app — no crea ni la sesión ni ninguna incidencia asociada.
  it('se bloquea si la cancha no está disponible', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const pabellonId = randomUUID()
    const canchaId = randomUUID()
    await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
    await admin.from('canchas').insert({
      id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}`, disponible: false,
    })
    limpieza.pabellon(pabellonId)
    const equipoId = await crearEquipoDePrueba(idPrincipal)

    const resultado = await accionComo('entrenadorPrincipal', () =>
      crearEntrenamientoPuntual({
        equipoId,
        canchaId,
        fechaHora: new Date(Date.now() + 60 * 60_000).toISOString(),
        duracionMinutos: 90,
        tipoBalon: 'v4000',
      })
    )
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(/no está disponible/i)

    const { data: sinCrear } = await admin.from('sesiones').select('id').eq('cancha_id', canchaId).maybeSingle()
    expect(sinCrear).toBeNull()
  })
})

// Bugfix #652 (auditoría #650): solo exigía sesión, y la función SQL
// crear_entrenamiento_puntual() (SECURITY DEFINER) tampoco comprobaba el rol
// — un deportista o un tutor creaba sesiones en cualquier equipo y cancha.
// Entrenadores (en cualquier equipo) y el admin.
describe('bugfix #652 — solo entrenadores y admin', () => {
  async function perfilDePrueba(rol: 'deportista' | 'tutor'): Promise<string> {
    return limpieza.usuario(await crearPerfilDePrueba(`${rol}-${randomUUID()}@test.local`, { rol }))
  }

  async function comoPerfil<T>(usuarioId: string, accion: () => Promise<T>): Promise<T> {
    const token = await crearSesion(usuarioId)
    return almacenCookiePeticion.run(construirCookieSesion(token), accion)
  }

  async function eventosDelEquipo(equipoId: string): Promise<number> {
    const { count } = await admin.from('eventos').select('id', { count: 'exact', head: true }).eq('equipo_id', equipoId)
    return count ?? 0
  }

  it.each(['deportista', 'tutor'] as const)('un %s no puede crear un entrenamiento puntual', async (rol) => {
    const usuarioId = await perfilDePrueba(rol)
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()

    const resultado = await comoPerfil(usuarioId, () =>
      crearEntrenamientoPuntual({
        equipoId,
        canchaId,
        fechaHora: new Date(Date.now() + 60 * 60_000).toISOString(),
        duracionMinutos: 90,
        tipoBalon: 'v4000',
      })
    )

    expect(resultado).toEqual({ ok: false, error: 'No tienes permiso para crear entrenamientos puntuales.' })
    expect(await eventosDelEquipo(equipoId)).toBe(0)
  })

  it('un deportista no recibe equipos ni pabellones, ni puede comprobar conflictos', async () => {
    const usuarioId = await perfilDePrueba('deportista')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()

    const datos = await comoPerfil(usuarioId, () => cargarDatosEntrenamientoPuntual())
    const conflictos = await comoPerfil(usuarioId, () =>
      comprobarConflictoHorarioPuntual(canchaId, '2026-06-20T10:00:00.000Z', 90, equipoId)
    )

    expect(datos).toEqual({ misEquipos: [], todosLosEquipos: [], pabellones: [], duracionPorDefectoMinutos: 90 })
    expect(conflictos).toEqual({ ok: false, error: 'No tienes permiso para crear entrenamientos puntuales.' })
  })

  it('el director técnico (sin acceso a Entrenador) tampoco', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()

    const conflictos = await accionComo('directorTecnico', () =>
      comprobarConflictoHorarioPuntual(canchaId, '2026-06-20T10:00:00.000Z', 90, equipoId)
    )

    expect(conflictos).toEqual({ ok: false, error: 'No tienes permiso para crear entrenamientos puntuales.' })
  })

  it('el admin sí puede', async () => {
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()

    const conflictos = await accionComo('admin', () =>
      comprobarConflictoHorarioPuntual(canchaId, '2026-06-20T10:00:00.000Z', 90, equipoId)
    )

    expect(conflictos).toEqual({ ok: true, conflictos: [] })
  })

  it('la función SQL rechaza por su cuenta a quien no es admin ni entrenador', async () => {
    const usuarioId = await perfilDePrueba('deportista')
    const canchaId = await crearCanchaDePrueba()
    const equipoId = await crearEquipoDePrueba()

    await expect(
      conTransaccion(
        (client) =>
          client.query('select crear_entrenamiento_puntual($1, $2, $3, $4)', [
            equipoId,
            canchaId,
            new Date(Date.now() + 60 * 60_000).toISOString(),
            0,
          ]),
        usuarioId
      )
    ).rejects.toMatchObject({ code: '42501' })
    expect(await eventosDelEquipo(equipoId)).toBe(0)
  })
})

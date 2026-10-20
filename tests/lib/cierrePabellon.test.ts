import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { fechaHoyEnZonaClub, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import {
  actividadesAbiertas,
  asignarCierrePendiente,
  cierresDePabellon,
  cierresPendientesDeUsuario,
  entrenadoresDelUltimoTurno,
  guardarCierreCompletado,
  itemsChecklistDePabellon,
  referenciaDePartido,
  referenciaDeSesion,
  requiereChecklist,
} from '@/lib/pabellones/cierrePabellon'
import { admin, idDeUsuarioDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// Feature #450: cuándo toca la checklist de cierre del pabellón. Requiere la
// migración 1792400000000_450-checklist-cierre-pabellon aplicada en local.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

let principalId: string
let secundarioId: string
let ajenoId: string
beforeAll(async () => {
  principalId = await idDeUsuarioDePrueba('entrenadorPrincipal')
  secundarioId = await idDeUsuarioDePrueba('entrenadorSecundario')
  ajenoId = await idDeUsuarioDePrueba('entrenadorAjeno')
})

type Escenario = { pabellonId: string; canchaId: string; equipoId: string }

async function crearEscenario(): Promise<Escenario> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha ${canchaId}` })
  limpieza.pabellon(pabellonId)
  const equipoId = randomUUID()
  const { error } = await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}` })
  if (error) throw error
  limpieza.equipo(equipoId)
  return { pabellonId, canchaId, equipoId }
}

async function crearEvento(e: Escenario, minutosDesdeAhora = 0) {
  const { data, error } = await admin
    .from('eventos')
    .insert({
      tipo: 'entrenamiento',
      equipo_id: e.equipoId,
      cancha_id: e.canchaId,
      fecha_hora: new Date(Date.now() + minutosDesdeAhora * 60_000).toISOString(),
      duracion_minutos: 90,
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`evento: ${error?.message}`)
  return data.id as string
}

async function crearSesion(e: Escenario, estado: string, responsable: string, minutos = 0) {
  const eventoId = await crearEvento(e, minutos)
  const { data, error } = await admin
    .from('sesiones')
    .insert({ evento_id: eventoId, estado, entrenador_asignado_id: responsable, entrenador_real_id: responsable })
    .select('id')
    .single()
  if (error || !data) throw new Error(`sesión: ${error?.message}`)
  return data.id as string
}

async function crearPartido(e: Escenario, datos: Record<string, unknown>) {
  const eventoId = await crearEvento(e)
  const { data, error } = await admin
    .from('partidos')
    .insert({ evento_id: eventoId, rival: 'Rival de prueba', es_local: true, estado: 'confirmado', ...datos })
    .select('id')
    .single()
  if (error || !data) throw new Error(`partido: ${error?.message}`)
  return data.id as string
}

async function crearItem(pabellonId: string) {
  const { error } = await admin.from('pabellon_checklist_items').insert({ pabellon_id: pabellonId, texto: 'Puerta cerrada', orden: 1 })
  if (error) throw error
}

describe('requiereChecklist', () => {
  it('no la pide si el pabellón no tiene elementos', async () => {
    const e = await crearEscenario()
    const sesionId = await crearSesion(e, 'en_curso', principalId)
    const resultado = await conTransaccionSistema(async (client) =>
      requiereChecklist(client, (await referenciaDeSesion(client, sesionId))!, { sesionIds: [sesionId] })
    )
    expect(resultado.requiere).toBe(false)
  })

  it('la pide al cerrar la última sesión del día, y no mientras queda otra abierta', async () => {
    const e = await crearEscenario()
    await crearItem(e.pabellonId)
    const primera = await crearSesion(e, 'en_curso', principalId)
    const segunda = await crearSesion(e, 'pendiente', secundarioId)

    const comprobar = (id: string) =>
      conTransaccionSistema(async (client) => requiereChecklist(client, (await referenciaDeSesion(client, id))!, { sesionIds: [id] }))

    expect((await comprobar(primera)).requiere).toBe(false)
    await admin.from('sesiones').update({ estado: 'finalizada' }).eq('id', segunda)
    expect((await comprobar(primera)).requiere).toBe(true)
  })

  it('una sesión cancelada no cuenta como actividad abierta', async () => {
    const e = await crearEscenario()
    await crearItem(e.pabellonId)
    const sesionId = await crearSesion(e, 'en_curso', principalId)
    await crearSesion(e, 'cancelada', secundarioId)
    const resultado = await conTransaccionSistema(async (client) =>
      requiereChecklist(client, (await referenciaDeSesion(client, sesionId))!, { sesionIds: [sesionId] })
    )
    expect(resultado.requiere).toBe(true)
  })

  it('un partido local sigue abierto hasta que se cierra para el material, aunque la federación lo dé por finalizado', async () => {
    const e = await crearEscenario()
    const sesionId = await crearSesion(e, 'en_curso', principalId)
    const partidoId = await crearPartido(e, { estado: 'finalizado' })

    const abiertas = () =>
      conTransaccionSistema(async (client) =>
        actividadesAbiertas(client, (await referenciaDeSesion(client, sesionId))!, { sesionIds: [sesionId] })
      )

    expect(await abiertas()).toBe(1)
    await admin.from('partidos').update({ cierre_material_en: new Date().toISOString() }).eq('id', partidoId)
    expect(await abiertas()).toBe(0)
  })

  it('un partido visitante o cancelado no cuenta', async () => {
    const e = await crearEscenario()
    const sesionId = await crearSesion(e, 'en_curso', principalId)
    await crearPartido(e, { es_local: false })
    await crearPartido(e, { estado: 'cancelado' })
    const abiertas = await conTransaccionSistema(async (client) =>
      actividadesAbiertas(client, (await referenciaDeSesion(client, sesionId))!, { sesionIds: [sesionId] })
    )
    expect(abiertas).toBe(0)
  })

  it('al cerrar un partido, él mismo se excluye y puede disparar la checklist', async () => {
    const e = await crearEscenario()
    await crearItem(e.pabellonId)
    const partidoId = await crearPartido(e, {})
    const resultado = await conTransaccionSistema(async (client) =>
      requiereChecklist(client, (await referenciaDePartido(client, partidoId))!, { partidoId })
    )
    expect(resultado.requiere).toBe(true)
  })

  it('un entrenamiento planificado de hoy cuya sesión aún no se ha creado cuenta como abierto', async () => {
    const e = await crearEscenario()
    await crearItem(e.pabellonId)
    const sesionId = await crearSesion(e, 'en_curso', principalId)
    // La otra cancha: el entrenador todavía no ha abierto la app, así que no hay evento ni sesión.
    const otraCanchaId = randomUUID()
    await admin.from('canchas').insert({ id: otraCanchaId, pabellon_id: e.pabellonId, nombre: `Otra ${otraCanchaId}` })
    const { error } = await admin.from('horarios_planificados').insert({
      equipo_id: e.equipoId,
      cancha_id: otraCanchaId,
      dia_semana: fechaHoyEnZonaClub(zona).diaSemana,
      hora_inicio: '22:30',
      duracion_minutos: 90,
      vigente_desde: '2020-01-01',
    })
    if (error) throw error

    const comprobar = () =>
      conTransaccionSistema(async (client) =>
        requiereChecklist(client, (await referenciaDeSesion(client, sesionId))!, { sesionIds: [sesionId] })
      )

    expect((await comprobar()).requiere).toBe(false)

    // Una vez cancelada esa ocurrencia, ya no es actividad pendiente.
    await admin.from('horarios_ocurrencias_canceladas').insert({
      horario_planificado_id: (await admin.from('horarios_planificados').select('id').eq('cancha_id', otraCanchaId).single()).data!.id,
      fecha: fechaHoyEnZonaClub(zona).fechaISO,
      motivo: 'otros',
    })
    expect((await comprobar()).requiere).toBe(true)
  })

  it('no la vuelve a pedir si ya está asignada ese día', async () => {
    const e = await crearEscenario()
    await crearItem(e.pabellonId)
    const sesionId = await crearSesion(e, 'en_curso', principalId)
    await conTransaccionSistema(async (client) => {
      const ref = (await referenciaDeSesion(client, sesionId))!
      await asignarCierrePendiente(client, ref, secundarioId)
      expect((await requiereChecklist(client, ref, { sesionIds: [sesionId] })).requiere).toBe(false)
    })
  })
})

describe('entrenadoresDelUltimoTurno', () => {
  it('devuelve a los entrenadores de las actividades que acaban más tarde, sin quien reasigna', async () => {
    const e = await crearEscenario()
    const mia = await crearSesion(e, 'en_curso', principalId, 0)
    await crearSesion(e, 'en_curso', secundarioId, 0)
    await crearSesion(e, 'finalizada', ajenoId, -240)
    const turno = await conTransaccionSistema(async (client) =>
      entrenadoresDelUltimoTurno(client, (await referenciaDeSesion(client, mia))!, principalId)
    )
    expect(turno.map((t) => t.id)).toEqual([secundarioId])
  })
})

describe('guardarCierreCompletado y cierres pendientes', () => {
  it('completa un cierre pendiente conservando el texto de cada elemento', async () => {
    const e = await crearEscenario()
    await crearItem(e.pabellonId)
    const sesionId = await crearSesion(e, 'en_curso', principalId)

    await conTransaccionSistema(async (client) => {
      const ref = (await referenciaDeSesion(client, sesionId))!
      await asignarCierrePendiente(client, ref, secundarioId)
      const pendientes = await cierresPendientesDeUsuario(client, secundarioId)
      const cierre = pendientes.find((p) => p.fecha === ref.fecha && p.pabellonNombre.includes(e.pabellonId))
      expect(cierre).toBeDefined()

      const items = await itemsChecklistDePabellon(client, e.pabellonId)
      const cierreId = await guardarCierreCompletado(client, ref, secundarioId, items, new Map())
      expect(cierreId).toBe(cierre!.id)

      const { rows } = await client.query('select estado, completado_por from cierres_pabellon where id = $1', [cierreId])
      expect(rows[0]).toMatchObject({ estado: 'completado', completado_por: secundarioId })
      const { rows: marcados } = await client.query('select texto from cierres_pabellon_items where cierre_id = $1', [cierreId])
      expect(marcados.map((m) => m.texto)).toEqual(['Puerta cerrada'])
      expect((await cierresPendientesDeUsuario(client, secundarioId)).some((p) => p.id === cierreId)).toBe(false)
    })
  })
})

describe('cierresDePabellon', () => {
  it('reúne la checklist del día y los entrenamientos que cerró el sistema', async () => {
    const e = await crearEscenario()
    await crearItem(e.pabellonId)
    const sesionId = await crearSesion(e, 'finalizada', principalId)
    await admin.from('historial_cierres_automaticos').insert({ sesion_id: sesionId, comentario: 'cierre automático de prueba' })

    const dias = await conTransaccionSistema(async (client) => {
      const ref = (await referenciaDeSesion(client, sesionId))!
      await asignarCierrePendiente(client, ref, secundarioId)
      return cierresDePabellon(client, e.pabellonId)
    })

    expect(dias).toHaveLength(1)
    expect(dias[0].cierre).toMatchObject({ estado: 'pendiente', items: [] })
    expect(dias[0].cierre?.asignadoNombre).toBeTruthy()
    expect(dias[0].cerradasAutomaticamente).toHaveLength(1)
    expect(dias[0].cerradasAutomaticamente[0].sesionId).toBe(sesionId)
  })

  it('un pabellón sin cierres ni cierres automáticos devuelve una lista vacía', async () => {
    const e = await crearEscenario()
    await crearSesion(e, 'finalizada', principalId)
    expect(await conTransaccionSistema((client) => cierresDePabellon(client, e.pabellonId))).toEqual([])
  })
})

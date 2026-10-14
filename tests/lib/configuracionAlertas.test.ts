import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, afterEach } from 'vitest'
import { guardarConfiguracionAlertas } from '@/app/admin/operaciones/actions'
import { detectarAlertasEntrenamientoInsuficiente } from '@/lib/operaciones/detectarAlertasEntrenamientoInsuficiente'
import { registrarPaginaHuerfana } from '@/lib/operaciones/registrarPaginaHuerfana'
import { obtenerConfiguracionAlertas, type CodigoAlerta } from '@/lib/operaciones/configuracionAlertas'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { accionComo } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

// Feature #570: la configuración es global (una fila por alerta y club), así
// que cada test que la cambie la deja otra vez activa al terminar — el resto
// de suites (detectarAlertas…, registrarPaginaHuerfana) dan por hecho que
// ambas alertas están activas.
afterEach(async () => {
  await conTransaccionPropietario((client) =>
    client.query(`update configuracion_alertas set activa = true where club_id = club_unico_id()`)
  )
})

async function fijarActiva(codigo: CodigoAlerta, activa: boolean): Promise<void> {
  await conTransaccionPropietario((client) =>
    client.query('update configuracion_alertas set activa = $1 where club_id = club_unico_id() and codigo = $2', [activa, codigo])
  )
}

async function leerConfiguracion() {
  return conTransaccionSistema((client) => obtenerConfiguracionAlertas(client))
}

// Mismo escenario mínimo que tests/lib/detectarAlertasEntrenamientoInsuficiente.test.ts:
// equipo con un horario el lunes y ningún entrenamiento registrado, visto un miércoles.
const HOY = '2026-09-23'

async function crearEquipoSinEntrenar(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  limpieza.pabellon(pabellonId)

  const equipoId = randomUUID()
  await admin.from('equipos').insert({ id: equipoId, nombre: `Equipo de prueba ${equipoId}` })
  limpieza.equipo(equipoId)

  await admin
    .from('horarios_planificados')
    .insert({ equipo_id: equipoId, cancha_id: canchaId, dia_semana: 1, hora_inicio: '10:00', vigente_desde: '2020-01-01' })
  return equipoId
}

async function alertasDelEquipo(equipoId: string): Promise<string[]> {
  const { data } = await admin.from('operaciones').select('id').eq('equipo_id', equipoId).eq('tipo', 'alerta')
  const ids = (data ?? []).map((f) => f.id as string)
  for (const id of ids) limpieza.operacion(id)
  return ids
}

describe('configuración de alertas (feature #570)', () => {
  it('por defecto todas las alertas están activas', async () => {
    expect(await leerConfiguracion()).toEqual([
      { codigo: 'entrenamiento_insuficiente', activa: true },
      { codigo: 'pagina_no_encontrada', activa: true },
      { codigo: 'invitacion_no_aceptada', activa: true },
      { codigo: 'intentos_acceso_repetidos', activa: true },
      { codigo: 'acta_irregular', activa: true },
      { codigo: 'partido_sin_resultado', activa: true },
    ])
  })

  it('un admin guarda la configuración', async () => {
    const resultado = await accionComo('admin', () =>
      guardarConfiguracionAlertas([
        { codigo: 'entrenamiento_insuficiente', activa: false },
        { codigo: 'pagina_no_encontrada', activa: true },
      ])
    )

    expect(resultado).toEqual({ ok: true })
    expect(await leerConfiguracion()).toEqual([
      { codigo: 'entrenamiento_insuficiente', activa: false },
      { codigo: 'pagina_no_encontrada', activa: true },
      { codigo: 'invitacion_no_aceptada', activa: true },
      { codigo: 'intentos_acceso_repetidos', activa: true },
      { codigo: 'acta_irregular', activa: true },
      { codigo: 'partido_sin_resultado', activa: true },
    ])
  })

  it('un no-admin no puede guardar y no cambia nada', async () => {
    const resultado = await accionComo('entrenadorPrincipal', () =>
      guardarConfiguracionAlertas([{ codigo: 'pagina_no_encontrada', activa: false }])
    )

    expect(resultado).toEqual({ ok: false, error: 'Solo un administrador puede hacer esto.' })
    expect((await leerConfiguracion()).every((c) => c.activa)).toBe(true)
  })

  it('rechaza un código de alerta desconocido', async () => {
    const resultado = await accionComo('admin', () =>
      guardarConfiguracionAlertas([{ codigo: 'inventada' as CodigoAlerta, activa: false }])
    )
    expect(resultado).toEqual({ ok: false, error: 'Alerta desconocida' })
  })

  it('con entrenamiento insuficiente desactivada no se genera, y al reactivarla vuelve a generarse', async () => {
    const equipoId = await crearEquipoSinEntrenar()

    await fijarActiva('entrenamiento_insuficiente', false)
    await conTransaccionSistema((client) => detectarAlertasEntrenamientoInsuficiente(client, HOY))
    expect(await alertasDelEquipo(equipoId)).toHaveLength(0)

    await fijarActiva('entrenamiento_insuficiente', true)
    await conTransaccionSistema((client) => detectarAlertasEntrenamientoInsuficiente(client, HOY))
    expect(await alertasDelEquipo(equipoId)).toHaveLength(1)
  })

  it('desactivar no borra las alertas ya generadas', async () => {
    const equipoId = await crearEquipoSinEntrenar()
    await conTransaccionSistema((client) => detectarAlertasEntrenamientoInsuficiente(client, HOY))

    await fijarActiva('entrenamiento_insuficiente', false)

    expect(await alertasDelEquipo(equipoId)).toHaveLength(1)
  })

  it('con página no encontrada desactivada no se registra la visita', async () => {
    const ruta = `/ruta-inventada-${randomUUID()}`
    await fijarActiva('pagina_no_encontrada', false)

    await almacenCookiePeticion.run('', () => registrarPaginaHuerfana(ruta))

    const { data } = await admin.from('operaciones').select('id').eq('descripcion', `Página no encontrada: ${ruta}`)
    for (const fila of data ?? []) limpieza.operacion(fila.id as string)
    expect(data).toHaveLength(0)
  })
})

import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { actualizarPartidosJugados } from '@/lib/competiciones/actualizarPartidosJugados'
import { sincronizarFilas } from '@/lib/competiciones/sincronizarCompeticionesActivas'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza, marcaDeTiempoBD, borrarSincronizacionesDesde } from '../setup/limpiezaDatosPrueba'

// Feature #601: la federación se simula sustituyendo la sincronización por
// competición — cada llamada deja su fila en el historial, como la real, y
// "publica" el resultado de los partidos de `competicionesQuePublican`.
const competicionesQuePublican = new Set<string>()
vi.mock('@/lib/competiciones/sincronizarCompeticionesActivas', async (original) => ({
  ...(await original<typeof import('@/lib/competiciones/sincronizarCompeticionesActivas')>()),
  sincronizarFilas: vi.fn(async (filas: { id: string; adaptador: string }[]) => {
    await conTransaccionPropietario(async (client) => {
      for (const fila of filas) {
        await client.query(
          `insert into historial_sincronizaciones_competicion (competicion_id, proveedor_id, resultado)
           select id, proveedor_id, 'exito' from competiciones where id = $1`,
          [fila.id]
        )
        if (competicionesQuePublican.has(fila.id)) {
          await client.query(
            `update partidos set estado = 'finalizado', sets_favor = 3, sets_contra = 1 where competicion_id = $1`,
            [fila.id]
          )
        }
      }
    })
    return filas.map((f) => ({ competicionId: f.id, resultado: { ok: true as const } }))
  }),
}))

const limpieza = registroDeLimpieza()
// La actualización recorre todos los partidos pendientes, también los que
// no son de prueba: su historial (simulado) y sus alertas se borran igual.
let inicioFichero: string
beforeAll(async () => {
  inicioFichero = await marcaDeTiempoBD()
})
afterAll(async () => {
  await limpieza.limpiar()
  await borrarSincronizacionesDesde(inicioFichero)
})

beforeEach(() => {
  vi.mocked(sincronizarFilas).mockClear()
  competicionesQuePublican.clear()
})

async function ejecutar() {
  const resultado = await actualizarPartidosJugados()
  for (const id of resultado.alertas) limpieza.operacion(id)
  return resultado
}

function competicionesSincronizadas(): string[] {
  return vi.mocked(sincronizarFilas).mock.calls.flatMap(([filas]) => filas.map((f) => f.id))
}

async function crearCompeticion(proveedorCode = 'fmvb'): Promise<{ equipoId: string; competicionId: string }> {
  const equipoId = limpieza.equipo(randomUUID())
  return conTransaccionPropietario(async (client) => {
    await client.query('insert into equipos (id, nombre) values ($1, $2)', [equipoId, `Equipo de prueba ${equipoId}`])
    const { rows } = await client.query<{ id: string }>(
      `insert into competiciones (equipo_id, proveedor_id, external_id, temporada_externa)
       select $1, id, $2, '2025-2026' from proveedores_competicion where code = $3
       returning id`,
      [equipoId, `grp-${randomUUID()}`, proveedorCode]
    )
    return { equipoId, competicionId: limpieza.competicion(rows[0].id) }
  })
}

type OpcionesPartido = { estado?: string; origen?: string; fechaPorConfirmar?: boolean }

/** Partido que empezó hace `minutos` minutos (según el reloj de la base). */
async function crearPartido(
  { equipoId, competicionId }: { equipoId: string; competicionId: string },
  minutos: number,
  { estado = 'confirmado', origen = 'sincronizado', fechaPorConfirmar = false }: OpcionesPartido = {}
): Promise<string> {
  return conTransaccionPropietario(async (client) => {
    const { rows: evento } = await client.query<{ id: string }>(
      `insert into eventos (tipo, equipo_id, fecha_hora) values ('partido', $1, now() - make_interval(mins => $2)) returning id`,
      [equipoId, minutos]
    )
    const { rows } = await client.query<{ id: string }>(
      `insert into partidos (evento_id, rival, es_local, estado, origen, competicion_id, fecha_por_confirmar)
       values ($1, 'Rival de prueba', true, $2, $3, $4, $5) returning id`,
      [evento[0].id, estado, origen, competicionId, fechaPorConfirmar]
    )
    return rows[0].id
  })
}

/** Sincronización de la competición `minutosDesdeComienzo` después de que empezara un partido que empezó hace `minutosPartido`. */
async function registrarSincronizacion(competicionId: string, minutosPartido: number, minutosDesdeComienzo: number) {
  await conTransaccionPropietario((client) =>
    client.query(
      `insert into historial_sincronizaciones_competicion (competicion_id, proveedor_id, resultado, creado_en)
       select id, proveedor_id, 'error', now() - make_interval(mins => $2) + make_interval(mins => $3)
         from competiciones where id = $1`,
      [competicionId, minutosPartido, minutosDesdeComienzo]
    )
  )
}

async function alertasDelPartido(partidoId: string): Promise<{ id: string; descripcion: string; area_responsable: string }[]> {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<{ id: string; descripcion: string; area_responsable: string }>(
      `select id, descripcion, area_responsable from operaciones where tipo = 'alerta' and partido_id = $1`,
      [partidoId]
    )
  )
  return rows
}

async function fijarAlertaActiva(activa: boolean) {
  await conTransaccionPropietario((client) =>
    client.query(`update configuracion_alertas set activa = $1 where codigo = 'partido_sin_resultado'`, [activa])
  )
}

describe('actualizarPartidosJugados — intentos (feature #601)', () => {
  it('antes de los 120 minutos no sincroniza; a partir de ahí sí', async () => {
    const temprano = await crearCompeticion()
    await crearPartido(temprano, 100)
    const vencido = await crearCompeticion()
    await crearPartido(vencido, 125)

    await ejecutar()

    expect(competicionesSincronizadas()).toContain(vencido.competicionId)
    expect(competicionesSincronizadas()).not.toContain(temprano.competicionId)
  })

  it('un intento ya cubierto por otra sincronización (p. ej. manual) no se repite; el siguiente sí', async () => {
    const cubierto = await crearCompeticion()
    await crearPartido(cubierto, 140)
    await registrarSincronizacion(cubierto.competicionId, 140, 125)
    const anteriorAlIntento = await crearCompeticion()
    await crearPartido(anteriorAlIntento, 140)
    await registrarSincronizacion(anteriorAlIntento.competicionId, 140, 110)
    const segundoIntento = await crearCompeticion()
    await crearPartido(segundoIntento, 155)
    await registrarSincronizacion(segundoIntento.competicionId, 155, 125)

    await ejecutar()

    expect(competicionesSincronizadas()).not.toContain(cubierto.competicionId)
    expect(competicionesSincronizadas()).toContain(anteriorAlIntento.competicionId)
    expect(competicionesSincronizadas()).toContain(segundoIntento.competicionId)
  })

  it('con el cron retrasado lanza solo el último intento vencido, y una vez por competición', async () => {
    const competicion = await crearCompeticion()
    await crearPartido(competicion, 175)
    await crearPartido(competicion, 160)

    await ejecutar()
    await ejecutar()

    expect(competicionesSincronizadas().filter((id) => id === competicion.competicionId)).toHaveLength(1)
  })

  it('no reintenta partidos finalizados, cancelados, aplazados, manuales, sin hora o de hace más de 24 horas', async () => {
    const finalizado = await crearCompeticion()
    await crearPartido(finalizado, 125, { estado: 'finalizado' })
    const cancelado = await crearCompeticion()
    await crearPartido(cancelado, 125, { estado: 'cancelado' })
    const aplazado = await crearCompeticion()
    await crearPartido(aplazado, 125, { estado: 'aplazado' })
    const manual = await crearCompeticion()
    await crearPartido(manual, 125, { origen: 'manual' })
    const sinHora = await crearCompeticion()
    await crearPartido(sinHora, 125, { fechaPorConfirmar: true })
    const antiguo = await crearCompeticion()
    await crearPartido(antiguo, 25 * 60)
    const proveedorManual = await crearCompeticion('manual')
    await crearPartido(proveedorManual, 125)

    await ejecutar()

    const sincronizadas = competicionesSincronizadas()
    for (const { competicionId } of [finalizado, cancelado, aplazado, manual, sinHora, antiguo, proveedorManual]) {
      expect(sincronizadas).not.toContain(competicionId)
    }
  })
})

// Feature #1062: las competiciones de Clupik se sincronizan una vez al día, a las 16:00.
describe('actualizarPartidosJugados — competiciones de Clupik', () => {
  it('ni las sincroniza tras cada partido ni crea su alerta', async () => {
    const competicion = await crearCompeticion('clupik-ads-sierra')
    const partido = await crearPartido(competicion, 185)
    await registrarSincronizacion(competicion.competicionId, 185, 181)

    await ejecutar()

    expect(competicionesSincronizadas()).not.toContain(competicion.competicionId)
    expect(await alertasDelPartido(partido)).toHaveLength(0)
  })
})

describe('actualizarPartidosJugados — alerta «Partido sin resultado» (feature #601)', () => {
  it('tras el intento de los 180 minutos sin resultado, crea una alerta para Administración, una sola vez', async () => {
    const competicion = await crearCompeticion()
    const partido = await crearPartido(competicion, 185)
    await registrarSincronizacion(competicion.competicionId, 185, 155)

    await ejecutar()
    await ejecutar()

    expect(competicionesSincronizadas().filter((id) => id === competicion.competicionId)).toHaveLength(1)
    const alertas = await alertasDelPartido(partido)
    expect(alertas).toHaveLength(1)
    expect(alertas[0].area_responsable).toBe('Administración')
    expect(alertas[0].descripcion).toMatch(/^Partido sin resultado tras la actualización automática: Equipo de prueba .+ - Rival de prueba, \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/)
  })

  it('no avisa si el último intento trae el resultado, ni antes del último intento', async () => {
    const publica = await crearCompeticion()
    competicionesQuePublican.add(publica.competicionId)
    const partidoPublicado = await crearPartido(publica, 185)
    const pendiente = await crearCompeticion()
    const partidoPendiente = await crearPartido(pendiente, 155)

    await ejecutar()

    expect(competicionesSincronizadas()).toEqual(expect.arrayContaining([publica.competicionId, pendiente.competicionId]))
    expect(await alertasDelPartido(partidoPublicado)).toHaveLength(0)
    expect(await alertasDelPartido(partidoPendiente)).toHaveLength(0)
  })

  it('con la alerta desactivada sigue sincronizando pero no avisa', async () => {
    const competicion = await crearCompeticion()
    const partido = await crearPartido(competicion, 185)

    await fijarAlertaActiva(false)
    try {
      await ejecutar()
    } finally {
      await fijarAlertaActiva(true)
    }

    expect(competicionesSincronizadas()).toContain(competicion.competicionId)
    expect(await alertasDelPartido(partido)).toHaveLength(0)
  })
})

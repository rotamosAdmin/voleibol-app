import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest'
import { obtenerCronologiaPartidoAction, recogerMarcadoresAction } from '@/lib/actions/marcador'
import { recogerMarcadores } from '@/lib/marcador/recogida'
import { conResultadoMarcador, obtenerResultadosMarcador } from '@/lib/marcador/resultado'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { crearSesion } from '@/lib/auth/sesion'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { construirCookieSesion } from '../setup/peticionComo'
import { crearPerfilDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Feature #1110: el resultado y la cronología que deja el marcador en directo.
// El marcador va simulado; la base, no. Siempre con ids: sin ellos, la
// recogida tocaría los partidos que hubiera en la base local.

const marcador = vi.hoisted(() => ({ disponible: vi.fn(), consultar: vi.fn() }))
vi.mock('@/lib/marcador/disponible', () => ({ marcadorDisponible: marcador.disponible }))
vi.mock('@/lib/marcador/cliente', () => ({ crearPartidoMarcador: vi.fn(), consultarPartidoMarcador: marcador.consultar }))

const limpieza = registroDeLimpieza()
type Cuenta = 'entrenador' | 'entrenadorRival' | 'deportista' | 'entrenadorAjeno' | 'admin'
const cuentas = {} as Record<Cuenta, string>
let enCasa: string
let derbiFuera: string

const sql = <T extends object>(consulta: string, valores: unknown[]) =>
  conTransaccionPropietario(async (client) => (await client.query<T>(consulta, valores)).rows)
type Fila = { estado: string; clave_edicion: string | null; sets_local: number | null; sets_visitante: number | null; cronologia: unknown[] | null; recogido_en: string | null }
const fila = async () => (await sql<Fila>('select * from marcadores_partido where partido_id = $1', [enCasa]))[0]
const comoUsuario = async <T,>(cuenta: Cuenta, accion: () => Promise<T>): Promise<T> =>
  almacenCookiePeticion.run(construirCookieSesion(await crearSesion(cuentas[cuenta])), accion)
const cronologia = (cuenta: Cuenta, partidoId = enCasa) => comoUsuario(cuenta, () => obtenerCronologiaPartidoAction(partidoId))

/** El partido como sale en las listas de `cuenta`. */
async function visto(partidoId: string, cuenta: Cuenta = 'entrenador') {
  const [p] = await sql<{ es_local: boolean; estado: string; sets_favor: number | null; sets_contra: number | null }>(
    'select es_local, estado, sets_favor, sets_contra from partidos where id = $1',
    [partidoId]
  )
  const guardado = await conTransaccion((client) => obtenerResultadosMarcador(client, [partidoId]), cuentas[cuenta])
  return conResultadoMarcador(
    { esLocal: p.es_local, estado: p.estado, setsFavor: p.sets_favor, setsContra: p.sets_contra, detalleSets: null },
    guardado.get(partidoId)
  )
}

const hace = (tiempo: string) =>
  sql('update eventos set fecha_hora = now() - $2::interval where id in (select evento_id from partidos where id = any($1))', [[enCasa, derbiFuera], tiempo])

const EN = '2026-12-12T10:00:00.000Z'
const punto = (set: number, team: 'A' | 'B', A: number, B: number) => ({ type: 'point', set, team, score: { A, B }, at: EN })
const TERMINADO = {
  code: 'K7M3QX',
  status: 'finished',
  updatedAt: EN,
  setsWon: { A: 2, B: 1 },
  sets: [
    { set: 1, score: { A: 25, B: 20 } },
    { set: 2, score: { A: 18, B: 25 } },
    { set: 3, score: { A: 15, B: 9 } },
  ],
  timeline: [punto(1, 'A', 25, 20), punto(2, 'B', 18, 25), punto(3, 'A', 15, 9)],
}

/** El marcador contesta `datos` y se recoge el partido, sin esperar los 30 segundos entre consultas. */
async function recogerCon(datos: object) {
  marcador.consultar.mockResolvedValue({ ok: true, datos })
  await recogerDeNuevo()
}
async function recogerDeNuevo() {
  await sql('update marcadores_partido set consultado_en = null where partido_id = $1', [enCasa])
  await recogerMarcadores([enCasa])
}

async function partido(equipoId: string, esLocal: boolean, rival: string): Promise<string> {
  const [evento] = await sql<{ id: string }>(
    "insert into eventos (tipo, equipo_id, fecha_hora, duracion_minutos) values ('partido', $1, now() - interval '2 hours', 90) returning id",
    [equipoId]
  )
  const [{ id }] = await sql<{ id: string }>(
    "insert into partidos (evento_id, es_local, rival, estado) values ($1, $2, $3, 'confirmado') returning id",
    [evento.id, esLocal, rival]
  )
  return id
}

beforeAll(async () => {
  for (const [nombre, rol] of [['entrenador', 'entrenador'], ['entrenadorRival', 'entrenador'], ['entrenadorAjeno', 'entrenador'], ['deportista', 'deportista'], ['admin', 'admin']] as const) {
    cuentas[nombre] = limpieza.usuario(await crearPerfilDePrueba(`recogida-${nombre}-${randomUUID()}@test.local`, { rol }))
  }
  const equipos: string[] = []
  for (const entrenador of [cuentas.entrenador, cuentas.entrenadorRival]) {
    const [{ id }] = await sql<{ id: string }>(
      'insert into equipos (nombre, entrenador_principal_id, club_id) values ($1, $2, club_unico_id()) returning id',
      [`Equipo recogida ${randomUUID()}`, entrenador]
    )
    equipos.push(limpieza.equipo(id))
  }
  await sql('insert into equipo_deportistas (persona_id, equipo_id) values ($1, $2)', [await personaIdDe(cuentas.deportista), equipos[0]])
  enCasa = await partido(equipos[0], true, 'Rival recogida')
  derbiFuera = await partido(equipos[1], false, 'Local recogida')
})

beforeEach(async () => {
  await sql('delete from marcadores_partido where partido_id = $1', [enCasa])
  await sql("update partidos set estado = 'confirmado', sets_favor = null, sets_contra = null where id = $1", [enCasa])
  await hace('2 hours')
  await sql(
    `insert into marcadores_partido (partido_id, partido_derbi_id, marcador_id, clave_edicion, codigo, enlace_seguir, estado)
     values ($1, $2, $3, 'clave-secreta', 'K7M3QX', 'https://marcador.example/v/K7M3QX', 'en_juego')`,
    [enCasa, derbiFuera, randomUUID()]
  )
  marcador.disponible.mockReset().mockResolvedValue(true)
  marcador.consultar.mockReset().mockResolvedValue({ ok: false, motivo: 'sin-respuesta' })
})

afterAll(() => limpieza.limpiar())

describe('resultado provisional', () => {
  it('al terminar sale en los dos partidos del derbi, cada uno desde su lado, sin finalizarlos', async () => {
    expect(await visto(enCasa)).toMatchObject({ marcadorPendiente: true, setsFavor: null, conCronologia: false })
    await recogerCon(TERMINADO)

    expect(await visto(enCasa)).toMatchObject({ estado: 'confirmado', resultadoProvisional: true, setsFavor: 2, setsContra: 1, detalleSets: [{ favor: 25, contra: 20 }, {}, {}], conCronologia: true })
    expect(await visto(derbiFuera, 'entrenadorRival')).toMatchObject({ resultadoProvisional: true, setsFavor: 1, setsContra: 2, conCronologia: true })
  })

  it('cuando llega el oficial, manda ese y la cronología se conserva y lo avisa', async () => {
    await recogerCon(TERMINADO)
    await sql("update partidos set estado = 'finalizado', sets_favor = 0, sets_contra = 3 where id = $1", [enCasa])
    const conOficial = await visto(enCasa)
    expect(conOficial).toMatchObject({ setsFavor: 0, setsContra: 3, conCronologia: true })
    expect(conOficial.resultadoProvisional).toBeUndefined()
    expect(await cronologia('entrenador')).toMatchObject({ setsLocal: 2, setsVisitante: 1, otroResultado: true })
  })

  it('anotado desde el set 2: enseña los sets y no inventa los puntos del primero', async () => {
    await recogerCon({
      ...TERMINADO,
      setsWon: { A: 2, B: 0 },
      startedAt: { set: 2, score: { A: 8, B: 5 } },
      sets: [{ set: 1, score: null }, { set: 2, score: { A: 25, B: 6 } }],
      timeline: [punto(2, 'A', 25, 6)],
    })
    expect(await visto(enCasa)).toMatchObject({ setsFavor: 2, setsContra: 0, detalleSets: null })
    expect(await cronologia('entrenador')).toMatchObject({ inicio: { set: 2, local: 8, visitante: 5 }, puntosSets: [null, { local: 25, visitante: 6 }] })
  })
})

describe('recogida', () => {
  it('a las 24 horas guarda lo anotado a medias, sin resultado, y borra la clave', async () => {
    await hace('25 hours')
    await recogerCon({ ...TERMINADO, status: 'playing' })
    expect(await fila()).toMatchObject({ estado: 'en_juego', clave_edicion: null, sets_local: null, recogido_en: expect.anything() })
    expect(await visto(enCasa)).toMatchObject({ setsFavor: null, conCronologia: true, marcadorPendiente: false })
    expect(await cronologia('entrenador')).toMatchObject({ terminado: false, setsLocal: null })
    marcador.consultar.mockClear()
    await recogerDeNuevo()
    expect(marcador.consultar).not.toHaveBeenCalled()
  })

  it('un final corregido en el marcador se pone al día al cerrarlo', async () => {
    await recogerCon(TERMINADO)
    expect((await fila()).clave_edicion).toBe('clave-secreta')
    await hace('25 hours')
    await recogerCon({ ...TERMINADO, setsWon: { A: 1, B: 2 } })
    expect(await fila()).toMatchObject({ sets_local: 1, sets_visitante: 2, clave_edicion: null })
  })

  it('si el marcador no contesta, se deja para la próxima vez; a los 30 días se cierra con lo que haya', async () => {
    await recogerCon(TERMINADO)
    marcador.consultar.mockResolvedValue({ ok: false, motivo: 'sin-respuesta' })
    await hace('3 days')
    await recogerDeNuevo()
    expect((await fila()).clave_edicion).toBe('clave-secreta')
    await hace('31 days')
    await recogerDeNuevo()
    expect(await fila()).toMatchObject({ clave_edicion: null, sets_local: 2 })
  })

  it('a los 30 días, uno del que no se llegó a guardar nada se borra', async () => {
    await hace('31 days')
    await recogerDeNuevo()
    expect(await fila()).toBeUndefined()
  })

  it('una respuesta que no se entiende no guarda ningún resultado y se reintenta', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    await recogerCon({ ...TERMINADO, sets: 'x' })
    expect(await fila()).toMatchObject({ sets_local: null, cronologia: null, recogido_en: null })
  })
})

describe('quién ve qué', () => {
  it('la cronología: el equipo y Administración; nadie más, ni sin sesión, y nunca con la clave', async () => {
    await recogerCon(TERMINADO)
    for (const cuenta of ['entrenador', 'entrenadorRival', 'deportista', 'admin'] as const) {
      const respuesta = await cronologia(cuenta)
      expect(respuesta?.cronologia, cuenta).toHaveLength(3)
      expect(JSON.stringify(respuesta)).not.toContain('clave-secreta')
    }
    expect(await cronologia('entrenadorAjeno')).toBeNull()
    expect((await visto(enCasa, 'entrenadorAjeno')).conCronologia).toBe(false)
    expect(await obtenerCronologiaPartidoAction(enCasa)).toBeNull()
  })

  it('con el marcador del club desactivado no se pregunta, y lo guardado se sigue viendo', async () => {
    await recogerCon(TERMINADO)
    marcador.disponible.mockResolvedValue(false)
    expect(await visto(enCasa)).toMatchObject({ setsFavor: 2 })
    expect(await cronologia('deportista')).not.toBeNull()

    await sql("update marcadores_partido set estado = 'en_juego', sets_local = null, sets_visitante = null, consultado_en = null where partido_id = $1", [enCasa])
    marcador.consultar.mockClear()
    await comoUsuario('entrenador', () => recogerMarcadoresAction([enCasa]))
    expect(marcador.consultar).not.toHaveBeenCalled()
  })

  it('la acción de las listas recoge un partido pendiente, también por el otro lado del derbi', async () => {
    marcador.consultar.mockResolvedValue({ ok: true, datos: TERMINADO })
    await recogerMarcadoresAction([enCasa])
    expect(marcador.consultar).not.toHaveBeenCalled()
    await comoUsuario('entrenadorRival', () => recogerMarcadoresAction([derbiFuera]))
    expect(await fila()).toMatchObject({ estado: 'terminado', sets_local: 2 })
  })
})

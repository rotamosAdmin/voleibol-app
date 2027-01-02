import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest'
import { anotarPartidoAction, obtenerSituacionMarcadorAction } from '@/lib/actions/marcador'
import { crearSesion } from '@/lib/auth/sesion'
import { equiposParaMarcador, obtenerContextoMarcador } from '@/lib/marcador/partido'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { construirCookieSesion } from '../setup/peticionComo'
import { crearPerfilDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { filasVisibles } from '../setup/rlsDePrueba'

// Feature #1109: quién anota y quién sigue un partido, y que la clave de
// edición no sale del servidor. El marcador va simulado; la base, no.

const marcador = vi.hoisted(() => ({ disponible: vi.fn(), crear: vi.fn(), consultar: vi.fn() }))
vi.mock('@/lib/marcador/disponible', () => ({ marcadorDisponible: marcador.disponible }))
vi.mock('@/lib/marcador/cliente', () => ({ crearPartidoMarcador: marcador.crear, consultarPartidoMarcador: marcador.consultar }))

const limpieza = registroDeLimpieza()
const SIN_ACCIONES = { anotar: null, enlaceSeguir: null }

type Cuenta = 'entrenador' | 'segundo' | 'sustituto' | 'deportista' | 'familia' | 'familiaConvocada' | 'familiaAjena' | 'admin'
const cuentas = {} as Record<Cuenta, string>
let equipoId: string
let partidoId: string

const comoUsuario = async <T,>(cuenta: Cuenta, accion: () => Promise<T>): Promise<T> =>
  almacenCookiePeticion.run(construirCookieSesion(await crearSesion(cuentas[cuenta])), accion)
const situacion = (cuenta: Cuenta) => comoUsuario(cuenta, () => obtenerSituacionMarcadorAction(partidoId))
const anotar = (cuenta: Cuenta) => comoUsuario(cuenta, () => anotarPartidoAction(partidoId))

const sql = <T extends object>(consulta: string, valores: unknown[]) =>
  conTransaccionPropietario(async (client) => (await client.query<T>(consulta, valores)).rows)
const filas = () => sql<{ marcador_id: string; clave_edicion: string; estado: string }>('select * from marcadores_partido where partido_id = $1', [partidoId])
const cambiarPartido = (estado: string) => sql('update partidos set estado = $2 where id = $1', [partidoId, estado])
/** El marcador dice cómo va, y la próxima consulta le pregunta ya. */
async function marcadorEn(status: 'pending' | 'playing' | 'finished') {
  marcador.consultar.mockResolvedValue({ ok: true, datos: { code: 'K7M3QX', status, updatedAt: '2026-12-29T18:05:12.000Z' } })
  await sql('update marcadores_partido set consultado_en = null where partido_id = $1', [partidoId])
}

async function cuenta(nombre: Cuenta, rol: 'entrenador' | 'deportista' | 'tutor' | 'admin'): Promise<string> {
  cuentas[nombre] = limpieza.usuario(await crearPerfilDePrueba(`marcador-${nombre}-${randomUUID()}@test.local`, { rol }))
  return personaIdDe(cuentas[nombre])
}

/** Una familia: el tutor tiene cuenta y el deportista es una persona sin ella. */
async function familiaDe(tutorId: string, deportistaId: string) {
  const [{ id }] = await sql<{ id: string }>('insert into familias (club_id) values (club_unico_id()) returning id', [])
  limpieza.familia(id)
  await sql('insert into familia_tutores (familia_id, persona_id) values ($1, $2)', [id, tutorId])
  await sql('insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2)', [id, deportistaId])
}

async function deportistaSinCuenta(): Promise<string> {
  const [{ id }] = await sql<{ id: string }>(
    "insert into personas (nombre_pila, primer_apellido, club_id) values ($1, '', club_unico_id()) returning id",
    [`Marcador ${randomUUID()}`]
  )
  return limpieza.persona(id)
}

beforeAll(async () => {
  await cuenta('entrenador', 'entrenador')
  await cuenta('segundo', 'entrenador')
  await cuenta('sustituto', 'entrenador')
  await cuenta('admin', 'admin')
  const deportista = await cuenta('deportista', 'deportista')
  const familia = await cuenta('familia', 'tutor')
  const familiaConvocada = await cuenta('familiaConvocada', 'tutor')
  const familiaAjena = await cuenta('familiaAjena', 'tutor')

  const [equipo] = await sql<{ id: string }>(
    'insert into equipos (nombre, entrenador_principal_id, entrenador_secundario_id, club_id) values ($1, $2, $3, club_unico_id()) returning id',
    [`Equipo marcador ${randomUUID()}`, cuentas.entrenador, cuentas.segundo]
  )
  equipoId = limpieza.equipo(equipo.id)

  // Una deportista del equipo fuera de la convocatoria y otra de otro equipo, convocada.
  const convocada = await deportistaSinCuenta()
  await sql('insert into equipo_deportistas (persona_id, equipo_id) values ($1, $2)', [deportista, equipoId])
  await familiaDe(familia, deportista)
  await familiaDe(familiaConvocada, convocada)
  await familiaDe(familiaAjena, await deportistaSinCuenta())

  const [evento] = await sql<{ id: string }>(
    "insert into eventos (tipo, equipo_id, fecha_hora, duracion_minutos) values ('partido', $1, now() - interval '2 hours', 90) returning id",
    [equipoId]
  )
  const [partido] = await sql<{ id: string }>(
    "insert into partidos (evento_id, es_local, rival, estado, entrenador_real_id, convocatoria_generada_en) values ($1, true, 'Rival marcador', 'confirmado', $2, now()) returning id",
    [evento.id, cuentas.sustituto]
  )
  partidoId = partido.id
  await sql('insert into convocatorias_partido (partido_id, deportista_id) values ($1, $2)', [partidoId, convocada])
})

beforeEach(async () => {
  await sql('delete from marcadores_partido where partido_id = $1', [partidoId])
  await cambiarPartido('confirmado')
  marcador.disponible.mockReset().mockResolvedValue(true)
  marcador.consultar.mockReset().mockResolvedValue({ ok: false, motivo: 'sin-respuesta' })
  marcador.crear.mockReset().mockImplementation(async ({ id }: { id: string }, clave: string) => ({
    ok: true,
    datos: {
      code: 'K7M3QX',
      editUrl: `https://marcador.example/#/anotar/${id}?k=${clave}`,
      followUrl: 'https://marcador.example/v/K7M3QX',
    },
  }))
})

afterAll(() => limpieza.limpiar())

describe('quién puede', () => {
  it.each<Cuenta>(['entrenador', 'segundo', 'sustituto', 'familia', 'familiaConvocada'])('%s anota', async (nombre) => {
    expect(await situacion(nombre)).toEqual({ anotar: 'empezar', enlaceSeguir: null })
    expect((await anotar(nombre)).ok).toBe(true)
  })

  it.each<Cuenta>(['deportista', 'familiaAjena', 'admin'])('%s no anota, tampoco llamando a la acción', async (nombre) => {
    expect(await situacion(nombre)).toEqual(SIN_ACCIONES)
    expect(await anotar(nombre)).toEqual({ ok: false, error: 'No puedes anotar este partido.' })
    expect(await filas()).toHaveLength(0)
    expect(marcador.crear).not.toHaveBeenCalled()
  })

  it('en juego, el deportista sigue y la familia sigue o releva; ninguna respuesta lleva la clave', async () => {
    await anotar('familia')
    await marcadorEn('playing')

    const familia = await situacion('familia')
    const deportista = await situacion('deportista')

    expect(familia).toEqual({ anotar: 'relevo', enlaceSeguir: 'https://marcador.example/v/K7M3QX' })
    expect(deportista).toEqual({ anotar: null, enlaceSeguir: 'https://marcador.example/v/K7M3QX' })
    expect(await situacion('familiaAjena')).toEqual(SIN_ACCIONES)
    const [{ clave_edicion }] = await filas()
    expect(JSON.stringify([familia, deportista])).not.toContain(clave_edicion)
    // Tres personas seguidas: una sola pregunta al marcador.
    expect(marcador.consultar).toHaveBeenCalledTimes(1)
  })

  it('la tabla no se lee con la sesión de nadie, ni la de un admin', async () => {
    await anotar('familia')
    for (const nombre of ['admin', 'familia', 'entrenador'] as const) {
      expect(await filasVisibles(cuentas[nombre], 'select 1 from marcadores_partido where partido_id = $1', [partidoId])).toBe(0)
    }
  })
})

describe('anotar', () => {
  it('dos familias a la vez acaban en el mismo partido', async () => {
    const [una, otra] = await Promise.all([anotar('familia'), anotar('familiaConvocada')])
    expect(una.ok && otra.ok && una.url === otra.url).toBe(true)
    expect(await filas()).toHaveLength(1)
  })

  it('envía los equipos y los sets, el local primero, sin nombres de persona', async () => {
    await anotar('familia')
    const [datos] = marcador.crear.mock.calls[0]
    // El equipo propio puede llevar además el escudo que tenga el club; el rival, escrito a mano, ninguno.
    expect(datos).toEqual({
      id: (await filas())[0].marcador_id,
      teams: { A: expect.objectContaining({ name: expect.stringContaining('Equipo marcador'), color: expect.stringMatching(/^#[0-9a-f]{6}$/) }), B: { name: 'Rival marcador' } },
      bestOf: 5,
    })
  })

  it('el escudo del rival es el guardado de su proveedor, y el del club el de Ajustes en ese momento', async () => {
    const almacen = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public`
    const rival = `marcador-${randomUUID()}`
    const deshacer = new Error('deshacer')

    // Todo en una transacción que se deshace: el escudo del club lo comparten otros tests.
    await expect(
      conTransaccionPropietario(async (client) => {
        const equipos = async () => equiposParaMarcador((await obtenerContextoMarcador(client, partidoId))!.equipos, '#0F5A2A')
        const { rows } = await client.query<{ id: string }>(
          `insert into competiciones (equipo_id, proveedor_id, external_id)
           select $1, id, $2 from proveedores_competicion where code = 'fmvb' returning id`,
          [equipoId, rival]
        )
        await client.query('update partidos set competicion_id = $2, rival_club_id_externo = $3 where id = $1', [partidoId, rows[0].id, rival])
        await client.query('update clubes set escudo_url = $1', [`${almacen}/club/escudo-1.png`])

        // Sin escudo guardado todavía, solo el propio.
        expect((await equipos()).B).not.toHaveProperty('logoUrl')

        await client.query("insert into escudos_clubes (proveedor_code, club_id_externo, url, descargado_en) values ('fmvb', $1, $2, now())", [
          rival,
          `${almacen}/escudos/fmvb/${rival}.png`,
        ])
        expect(await equipos()).toMatchObject({
          A: { logoUrl: `${almacen}/club/escudo-1.png` },
          B: { logoUrl: `${almacen}/escudos/fmvb/${rival}.png` },
        })

        await client.query('update clubes set escudo_url = $1', [`${almacen}/club/escudo-2.png`])
        expect((await equipos()).A.logoUrl).toBe(`${almacen}/club/escudo-2.png`)
        throw deshacer
      })
    ).rejects.toBe(deshacer)
  })

  it('con el marcador del club desactivado no hay nada, ni llamando a la acción', async () => {
    marcador.disponible.mockResolvedValue(false)
    expect(await situacion('familia')).toEqual(SIN_ACCIONES)
    expect((await anotar('familia')).ok).toBe(false)
    expect(await filas()).toHaveLength(0)
  })

  it('con resultado, no crea nada y lo explica', async () => {
    await cambiarPartido('finalizado')
    expect(await situacion('familia')).toEqual(SIN_ACCIONES)
    expect(await anotar('familia')).toEqual({ ok: false, error: 'Este partido ya tiene resultado, así que no se puede anotar.' })
    expect(await filas()).toHaveLength(0)
  })

  it('si el resultado llega mientras se anota, se sigue hasta que termina', async () => {
    await anotar('familia')
    await cambiarPartido('finalizado')
    await marcadorEn('playing')
    expect(await situacion('familia')).toEqual({ anotar: null, enlaceSeguir: 'https://marcador.example/v/K7M3QX' })
    await marcadorEn('finished')
    expect(await situacion('familia')).toEqual(SIN_ACCIONES)
  })

  it.each(['cancelado', 'aplazado'])('%s: se rechaza', async (estado) => {
    await cambiarPartido(estado)
    expect((await anotar('familia')).ok).toBe(false)
    expect(marcador.crear).not.toHaveBeenCalled()
  })

  it('si el marcador no responde, lo dice y al reintentar es el mismo partido', async () => {
    marcador.crear.mockResolvedValueOnce({ ok: false, motivo: 'sin-respuesta' })
    expect(await anotar('familia')).toEqual({ ok: false, error: 'El marcador no responde ahora mismo. Inténtalo de nuevo.' })
    const [antes] = await filas()
    expect((await anotar('familia')).ok).toBe(true)
    expect((await filas())[0].marcador_id).toBe(antes.marcador_id)
  })

  it('un enlace que no es https no llega al navegador', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    marcador.crear.mockResolvedValueOnce({ ok: true, datos: { code: 'X', editUrl: 'javascript:alert(1)', followUrl: 'https://marcador.example/v/X' } })
    expect((await anotar('familia')).ok).toBe(false)
  })
})

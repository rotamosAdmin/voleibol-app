import { randomUUID } from 'node:crypto'
import { rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { describe, it, expect, vi, afterAll } from 'vitest'
import {
  anadirEquipoDeClubLiga,
  anadirParticipantePropioLiga,
  guardarPabellonExternoLiga,
  quitarParticipanteLiga,
  renombrarEquipoDeClubLiga,
} from '@/app/admin/ligas/edicionLigaActions'
import { eliminarClubDeLiga, guardarClubLiga } from '@/app/admin/ligas/clubesLigaActions'
import { eliminarLigaDeClub, guardarEdicionLiga } from '@/app/admin/ligas/actions'
import { eliminarPartidoDeLiga } from '@/app/admin/ligas/jornadasLigaActions'
import { obtenerClubesLiga } from '@/lib/ligas/clubesLiga'
import { obtenerEscudoParticipanteLiga } from '@/lib/ligas/escudoParticipanteLiga'
import { obtenerCabeceraEdicion, obtenerParticipantes } from '@/lib/ligas/edicionLiga'
import { REGLAS_LIGA_POR_DEFECTO } from '@/lib/ligas/reglasLiga'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #851: clubs de una liga (escudo y contacto opcionales), equipos
// dentro de su club, borrado de partidos pendientes y de la liga, contra la BD
// local real. Todo lo que se crea cuelga de una liga de prueba que la limpieza borra.

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

function formulario(datos: Record<string, string>): FormData {
  const formData = new FormData()
  for (const [clave, valor] of Object.entries(datos)) formData.set(clave, valor)
  return formData
}

async function crearEdicion(): Promise<{ ligaId: string; temporadaId: string; edicionId: string }> {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<{ id: string }>(
      `insert into proveedores_competicion (code, nombre, tipo, adaptador, activo, logo_url)
       values ($1, $2, 'liga', 'liga', true, 'http://x/l.png') returning id`,
      [`liga-${randomUUID().slice(0, 8)}`, `Liga de prueba ${randomUUID()}`]
    )
  )
  const ligaId = limpieza.liga(rows[0].id)
  const { data, error } = await admin
    .from('temporadas')
    .insert({ nombre: `Temporada de prueba ${randomUUID()}`, fecha_inicio: '2033-09-01', fecha_fin: '2034-06-30', activa: false, cerrada: false })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la temporada de prueba: ${error?.message}`)
  const temporadaId = limpieza.temporada(data.id as string)
  const alta = await accionComo('admin', () => guardarEdicionLiga(ligaId, temporadaId, REGLAS_LIGA_POR_DEFECTO))
  if (!alta.ok) throw new Error(alta.error)
  const edicion = await conTransaccionPropietario((client) => obtenerCabeceraEdicion(client, ligaId, temporadaId))
  return { ligaId, temporadaId, edicionId: edicion!.id }
}

const clubes = (edicionId: string) => conTransaccionPropietario((client) => obtenerClubesLiga(client, edicionId))
const participantes = (edicionId: string) => conTransaccionPropietario((client) => obtenerParticipantes(client, edicionId))

async function crearClub(edicionId: string, nombre = 'Club X'): Promise<number> {
  expect(await accionComo('admin', () => guardarClubLiga(edicionId, null, formulario({ nombre })))).toEqual({ ok: true })
  const club = (await clubes(edicionId)).find((c) => c.nombre === nombre)
  return club!.id as number
}

/** Un partido entre dos equipos externos de la edición, en el estado dado. */
async function crearPartido(edicionId: string, clubId: number, estado: string): Promise<{ partidoId: string; localId: string }> {
  expect(await accionComo('admin', () => anadirEquipoDeClubLiga(edicionId, clubId, 'Equipo A'))).toEqual({ ok: true })
  expect(await accionComo('admin', () => anadirEquipoDeClubLiga(edicionId, clubId, 'Equipo B'))).toEqual({ ok: true })
  const [a, b] = await participantes(edicionId)
  expect(await accionComo('admin', () => guardarPabellonExternoLiga(edicionId, null, { nombre: 'Pabellón', direccion: 'Calle 1', cancha1Nombre: 'C1', cancha2Nombre: 'C2' }))).toEqual({ ok: true })
  return conTransaccionPropietario(async (client) => {
    const { rows: pab } = await client.query<{ id: string }>('select id from liga_pabellones where edicion_id = $1', [edicionId])
    const { rows: jor } = await client.query<{ id: string }>(
      `insert into liga_jornadas (edicion_id, numero, fecha, liga_pabellon_id, partidos_por_equipo, hora_inicio, duracion_min)
       values ($1, 1, '2033-10-01', $2, 1, '10:00', 60) returning id`,
      [edicionId, pab[0].id]
    )
    const { rows } = await client.query<{ id: string }>(
      `insert into liga_partidos (edicion_id, jornada_id, local_id, visitante_id, cancha, franja, fecha_hora, estado)
       values ($1, $2, $3, $4, 1, 0, '2033-10-01T10:00:00Z', $5) returning id`,
      [edicionId, jor[0].id, a.id, b.id, estado]
    )
    return { partidoId: rows[0].id, localId: a.id }
  })
}

describe('clubes de la liga', () => {
  it('crea un club con solo el nombre y lo muestra junto al club propio', async () => {
    const { edicionId } = await crearEdicion()
    await crearClub(edicionId)

    const lista = await clubes(edicionId)
    expect(lista[0].propio).toBe(true)
    expect(lista.find((c) => c.nombre === 'Club X')).toMatchObject({ propio: false, escudoUrl: null, contactoPersona: null, contactoEmail: null, contactoNotas: null })
  })

  it('guarda y edita el contacto; el nombre nuevo llega a los equipos externos del club', async () => {
    const { edicionId } = await crearEdicion()
    const clubId = await crearClub(edicionId)
    await accionComo('admin', () => anadirEquipoDeClubLiga(edicionId, clubId, 'Club X 1'))

    const edicion = await accionComo('admin', () =>
      guardarClubLiga(edicionId, clubId, formulario({ nombre: 'Club Equis', contactoPersona: 'Ana', contactoEmail: 'ana@clubx.es', contactoNotas: 'clubx.es' }))
    )
    expect(edicion).toEqual({ ok: true })

    expect((await clubes(edicionId)).find((c) => c.id === clubId)).toMatchObject({ nombre: 'Club Equis', contactoPersona: 'Ana', contactoEmail: 'ana@clubx.es', contactoNotas: 'clubx.es' })
    expect(await participantes(edicionId)).toMatchObject([{ nombre: 'Club X 1', clubNombre: 'Club Equis', ligaClubId: clubId }])
  })

  it('rechaza un email mal escrito, un nombre repetido y el nombre del club propio', async () => {
    const { edicionId } = await crearEdicion()
    await crearClub(edicionId)
    const nombrePropio = (await clubes(edicionId))[0].nombre

    expect(await accionComo('admin', () => guardarClubLiga(edicionId, null, formulario({ nombre: 'Otro', contactoEmail: 'xx' })))).toMatchObject({
      ok: false,
      errores: { contactoEmail: expect.any(String) },
    })
    expect(await accionComo('admin', () => guardarClubLiga(edicionId, null, formulario({ nombre: 'club x' })))).toMatchObject({ ok: false, error: 'Ya existe un club con ese nombre en la liga.' })
    expect(await accionComo('admin', () => guardarClubLiga(edicionId, null, formulario({ nombre: nombrePropio })))).toMatchObject({ ok: false })
  })

  it('no edita ni borra el club propio', async () => {
    const { temporadaId, edicionId } = await crearEdicion()
    const { data } = await admin.from('equipos').insert({ nombre: `Equipo ${randomUUID()}`, temporada_id: temporadaId }).select('id').single()
    limpieza.equipo(data!.id as string)
    await accionComo('admin', () => anadirParticipantePropioLiga(edicionId, data!.id as string))
    const propio = (await clubes(edicionId)).find((c) => c.propio)!

    expect(await accionComo('admin', () => guardarClubLiga(edicionId, propio.id, formulario({ nombre: 'Otro nombre' })))).toMatchObject({ ok: false })
    expect(await accionComo('admin', () => eliminarClubDeLiga(edicionId, propio.id as number))).toMatchObject({ ok: false })
  })

  it('borra un club sin equipos y no uno con equipos', async () => {
    const { edicionId } = await crearEdicion()
    const conEquipos = await crearClub(edicionId, 'Con equipos')
    const vacio = await crearClub(edicionId, 'Vacío')
    await accionComo('admin', () => anadirEquipoDeClubLiga(edicionId, conEquipos, 'Equipo 1'))

    expect(await accionComo('admin', () => eliminarClubDeLiga(edicionId, conEquipos))).toMatchObject({ ok: false })
    expect(await accionComo('admin', () => eliminarClubDeLiga(edicionId, vacio))).toEqual({ ok: true })
    expect((await clubes(edicionId)).map((c) => c.nombre)).not.toContain('Vacío')
  })

  it('crea y renombra un equipo dentro de su club, sin teclear el club', async () => {
    const { edicionId } = await crearEdicion()
    const clubId = await crearClub(edicionId)

    expect(await accionComo('admin', () => anadirEquipoDeClubLiga(edicionId, clubId, ''))).toMatchObject({ ok: false })
    expect(await accionComo('admin', () => anadirEquipoDeClubLiga(edicionId, clubId, 'Club X 1'))).toEqual({ ok: true })
    expect(await accionComo('admin', () => anadirEquipoDeClubLiga(edicionId, clubId, 'club x 1'))).toMatchObject({ ok: false })
    const [equipo] = await participantes(edicionId)
    expect(equipo).toMatchObject({ nombre: 'Club X 1', clubNombre: 'Club X', ligaClubId: clubId })

    expect(await accionComo('admin', () => renombrarEquipoDeClubLiga(edicionId, clubId, equipo.id, 'Club X A'))).toEqual({ ok: true })
    expect(await participantes(edicionId)).toMatchObject([{ nombre: 'Club X A', ligaClubId: clubId }])
  })

  it('un equipo con partidos no se quita hasta borrar sus partidos pendientes', async () => {
    const { edicionId } = await crearEdicion()
    const clubId = await crearClub(edicionId)
    const { partidoId, localId } = await crearPartido(edicionId, clubId, 'pendiente')

    expect(await accionComo('admin', () => quitarParticipanteLiga(localId))).toMatchObject({ ok: false })
    expect(await accionComo('admin', () => eliminarPartidoDeLiga(partidoId))).toEqual({ ok: true })
    expect(await accionComo('admin', () => quitarParticipanteLiga(localId))).toEqual({ ok: true })
  })

  it('solo se borra un partido pendiente', async () => {
    for (const estado of ['en_curso', 'finalizado', 'no_jugado']) {
      const { edicionId } = await crearEdicion()
      const clubId = await crearClub(edicionId)
      const { partidoId } = await crearPartido(edicionId, clubId, estado)
      expect(await accionComo('admin', () => eliminarPartidoDeLiga(partidoId))).toMatchObject({ ok: false, error: 'Solo se puede borrar un partido que aún no se ha disputado.' })
    }
  })
})

describe('borrar una liga', () => {
  it('se borra con sus ediciones, clubs, equipos y partidos pendientes', async () => {
    const { ligaId, edicionId } = await crearEdicion()
    const clubId = await crearClub(edicionId)
    await crearPartido(edicionId, clubId, 'pendiente')

    expect(await accionComo('admin', () => eliminarLigaDeClub(ligaId))).toEqual({ ok: true })

    const { rows } = await conTransaccionPropietario((client) =>
      client.query(
        `select (select count(*) from proveedores_competicion where id = $1) as ligas,
                (select count(*) from liga_ediciones where proveedor_id = $1) as ediciones,
                (select count(*) from liga_clubes where proveedor_id = $1) as clubes`,
        [ligaId]
      )
    )
    expect(rows[0]).toMatchObject({ ligas: '0', ediciones: '0', clubes: '0' })
  })

  it('no se borra con resultados confirmados', async () => {
    const { ligaId, edicionId } = await crearEdicion()
    const clubId = await crearClub(edicionId)
    await crearPartido(edicionId, clubId, 'finalizado')

    expect(await accionComo('admin', () => eliminarLigaDeClub(ligaId))).toEqual({ ok: false, error: 'No se puede borrar una liga con resultados confirmados.' })
  })

  it('sin permiso no borra nada', async () => {
    const { ligaId } = await crearEdicion()
    expect(await accionComo('entrenadorPrincipal', () => eliminarLigaDeClub(ligaId))).toMatchObject({ ok: false })
  })
})

describe('escudo de un participante de liga (feature #851)', () => {
  it('es el de su club, y null si el club no tiene', async () => {
    const { edicionId } = await crearEdicion()
    const conEscudo = await crearClub(edicionId, 'Con escudo')
    const sinEscudo = await crearClub(edicionId, 'Sin escudo')
    await accionComo('admin', () => anadirEquipoDeClubLiga(edicionId, conEscudo, 'Equipo 1'))
    await accionComo('admin', () => anadirEquipoDeClubLiga(edicionId, sinEscudo, 'Equipo 2'))
    // Escudo como ruta de public/: public/ ya no tiene imágenes de club, así
    // que se crea una temporal y se borra siempre.
    const nombre = `prueba-escudo-liga-${randomUUID()}.png`
    const ruta = path.join(process.cwd(), 'public', nombre)
    await writeFile(ruta, await sharp({ create: { width: 8, height: 8, channels: 3, background: '#0F5A2A' } }).png().toBuffer())
    let escudo: Awaited<ReturnType<typeof obtenerEscudoParticipanteLiga>>
    try {
      await conTransaccionPropietario((client) => client.query('update liga_clubes set escudo_url = $1 where id = $2', [`/${nombre}`, conEscudo]))
      const lista = await participantes(edicionId)
      escudo = await obtenerEscudoParticipanteLiga(lista.find((p) => p.nombre === 'Equipo 1')!.id)
    } finally {
      await rm(ruta, { force: true })
    }
    const lista = await participantes(edicionId)

    expect(escudo?.cuerpo.byteLength).toBeGreaterThan(0)
    expect(await obtenerEscudoParticipanteLiga(lista.find((p) => p.nombre === 'Equipo 2')!.id)).toBeNull()
    expect(await obtenerEscudoParticipanteLiga('no-es-un-uuid')).toBeNull()
  })
})

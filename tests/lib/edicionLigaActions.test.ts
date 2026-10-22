import { randomUUID } from 'node:crypto'
import { describe, it, expect, vi, afterAll } from 'vitest'
import {
  anadirPabellonDelClubLiga,
  anadirParticipantePropioLiga,
  guardarPabellonExternoLiga,
  guardarParticipanteExternoLiga,
  quitarPabellonDeLiga,
  quitarParticipanteLiga,
} from '@/app/admin/ligas/edicionLigaActions'
import { guardarEdicionLiga } from '@/app/admin/ligas/actions'
import {
  obtenerCabeceraEdicion,
  obtenerEquiposDisponibles,
  obtenerPabellonesDelClub,
  obtenerPabellonesLiga,
  obtenerParticipantes,
} from '@/lib/ligas/edicionLiga'
import { REGLAS_LIGA_POR_DEFECTO } from '@/lib/ligas/reglasLiga'
import { accionComo } from '../setup/peticionComo'
import { admin } from '../setup/seedUsuarios'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

// Feature #829: participantes y pabellones de una edición de liga, contra la
// BD local real. Todo lo que se crea (liga, temporadas, equipos, pabellones)
// se registra para borrarlo; las ediciones y sus filas caen antes que los
// equipos y pabellones a los que apuntan (RESTRICT), como hace `limpiar()`.

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

const DATOS_PABELLON = { nombre: 'Pabellón Norte', direccion: 'Calle Mayor 1', cancha1Nombre: 'Cancha 1', cancha2Nombre: 'Cancha 2' }
const DATOS_EXTERNO = { nombre: 'Club X 1', clubNombre: 'Club X' }

async function crearTemporada(): Promise<string> {
  const { data, error } = await admin
    .from('temporadas')
    .insert({ nombre: `Temporada de prueba ${randomUUID()}`, fecha_inicio: '2033-09-01', fecha_fin: '2034-06-30', activa: false, cerrada: false })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear la temporada de prueba: ${error?.message}`)
  return limpieza.temporada(data.id as string)
}

async function crearEquipo(temporadaId: string): Promise<{ id: string; nombre: string }> {
  const id = randomUUID()
  const nombre = `Equipo de prueba ${id}`
  const { error } = await admin.from('equipos').insert({ id, nombre, temporada_id: temporadaId })
  if (error) throw new Error(`No se pudo crear el equipo de prueba: ${error.message}`)
  limpieza.equipo(id)
  return { id, nombre }
}

async function crearPabellon(canchas: string[]): Promise<{ id: string; nombre: string; canchas: string[] }> {
  const id = randomUUID()
  const nombre = `Pabellón de prueba ${id}`
  const { error } = await admin.from('pabellones').insert({ id, nombre })
  if (error) throw new Error(`No se pudo crear el pabellón de prueba: ${error.message}`)
  limpieza.pabellon(id)
  const ids: string[] = []
  for (const nombreCancha of canchas) {
    const { data, error: errorCancha } = await admin.from('canchas').insert({ pabellon_id: id, nombre: nombreCancha }).select('id').single()
    if (errorCancha || !data) throw new Error(`No se pudo crear la cancha de prueba: ${errorCancha?.message}`)
    ids.push(data.id as string)
  }
  return { id, nombre, canchas: ids }
}

/** Liga de prueba con una edición en una temporada nueva y abierta. */
async function crearEdicion(): Promise<{ ligaId: string; temporadaId: string; edicionId: string }> {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<{ id: string }>(
      `insert into proveedores_competicion (code, nombre, tipo, adaptador, activo, logo_url)
       values ($1, $2, 'liga', 'liga', true, 'http://x/l.png') returning id`,
      [`liga-${randomUUID().slice(0, 8)}`, `Liga de prueba ${randomUUID()}`]
    )
  )
  const ligaId = limpieza.liga(rows[0].id)
  const temporadaId = await crearTemporada()
  const alta = await accionComo('admin', () => guardarEdicionLiga(ligaId, temporadaId, REGLAS_LIGA_POR_DEFECTO))
  if (!alta.ok) throw new Error(alta.error)
  const edicion = await conTransaccionPropietario((client) => obtenerCabeceraEdicion(client, ligaId, temporadaId))
  return { ligaId, temporadaId, edicionId: edicion!.id }
}

const participantes = (edicionId: string) => conTransaccionPropietario((client) => obtenerParticipantes(client, edicionId))
const pabellones = (edicionId: string) => conTransaccionPropietario((client) => obtenerPabellonesLiga(client, edicionId))
const cerrarTemporada = (id: string, cerrada: boolean) => admin.from('temporadas').update({ cerrada }).eq('id', id)

describe('participantes', () => {
  it('añade un equipo propio de la temporada de la edición, con su nombre y el del club', async () => {
    const { temporadaId, edicionId } = await crearEdicion()
    const equipo = await crearEquipo(temporadaId)

    expect(await accionComo('admin', () => anadirParticipantePropioLiga(edicionId, equipo.id))).toEqual({ ok: true })

    const lista = await participantes(edicionId)
    expect(lista).toHaveLength(1)
    expect(lista[0]).toMatchObject({ nombre: equipo.nombre, equipoId: equipo.id, propio: true })
    expect(lista[0].clubNombre).not.toBe('')
  })

  it('solo admite equipos de la temporada de la edición y no repite', async () => {
    const { temporadaId, edicionId } = await crearEdicion()
    const ajeno = await crearEquipo(await crearTemporada())
    const propio = await crearEquipo(temporadaId)

    expect(await accionComo('admin', () => anadirParticipantePropioLiga(edicionId, ajeno.id))).toMatchObject({
      ok: false,
      error: 'Solo pueden participar equipos de la temporada de la edición.',
    })
    expect(await accionComo('admin', () => anadirParticipantePropioLiga(edicionId, propio.id))).toEqual({ ok: true })
    expect(await accionComo('admin', () => anadirParticipantePropioLiga(edicionId, propio.id))).toMatchObject({ ok: false })

    const disponibles = await conTransaccionPropietario((client) => obtenerEquiposDisponibles(client, edicionId))
    expect(disponibles.map((e) => e.id)).not.toContain(propio.id)
    expect(await participantes(edicionId)).toHaveLength(1)
  })

  it('el externo exige nombre y club, y no admite un nombre repetido', async () => {
    const { edicionId } = await crearEdicion()

    const sinClub = await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, null, { nombre: 'Club X 1', clubNombre: '' }))
    expect(sinClub).toMatchObject({ ok: false, errores: { clubNombre: expect.any(String) } })

    expect(await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, null, DATOS_EXTERNO))).toEqual({ ok: true })
    expect(await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, null, { nombre: 'club x 1', clubNombre: 'Otro' }))).toEqual({
      ok: false,
      error: 'Ya participa un equipo con ese nombre.',
    })
    expect(await participantes(edicionId)).toMatchObject([{ nombre: 'Club X 1', clubNombre: 'Club X', propio: false }])
  })

  it('un externo no puede llamarse como un equipo propio ya inscrito', async () => {
    const { temporadaId, edicionId } = await crearEdicion()
    const propio = await crearEquipo(temporadaId)
    await accionComo('admin', () => anadirParticipantePropioLiga(edicionId, propio.id))

    const resultado = await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, null, { nombre: propio.nombre, clubNombre: 'Club Y' }))
    expect(resultado).toMatchObject({ ok: false, error: 'Ya participa un equipo con ese nombre.' })
  })

  it('edita un externo y no un equipo propio', async () => {
    const { temporadaId, edicionId } = await crearEdicion()
    await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, null, DATOS_EXTERNO))
    const propio = await crearEquipo(temporadaId)
    await accionComo('admin', () => anadirParticipantePropioLiga(edicionId, propio.id))
    const lista = await participantes(edicionId)
    const externo = lista.find((p) => !p.propio)!
    const deClub = lista.find((p) => p.propio)!

    expect(await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, externo.id, { nombre: 'Club X 2', clubNombre: 'Club X' }))).toEqual({ ok: true })
    expect((await participantes(edicionId)).find((p) => p.id === externo.id)?.nombre).toBe('Club X 2')
    expect(await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, deClub.id, { nombre: 'Otro', clubNombre: 'Club' }))).toMatchObject({ ok: false })
  })

  it('quita un participante sin partidos (el equipo no se toca)', async () => {
    const { temporadaId, edicionId } = await crearEdicion()
    const propio = await crearEquipo(temporadaId)
    await accionComo('admin', () => anadirParticipantePropioLiga(edicionId, propio.id))
    const [participante] = await participantes(edicionId)

    expect(await accionComo('admin', () => quitarParticipanteLiga(participante.id))).toEqual({ ok: true })
    expect(await participantes(edicionId)).toHaveLength(0)
    const { rows } = await conTransaccionPropietario((client) => client.query('select 1 from equipos where id = $1', [propio.id]))
    expect(rows).toHaveLength(1)
  })

  it('una temporada cerrada no admite altas ni bajas', async () => {
    const { temporadaId, edicionId } = await crearEdicion()
    const propio = await crearEquipo(temporadaId)
    await accionComo('admin', () => anadirParticipantePropioLiga(edicionId, propio.id))
    const [participante] = await participantes(edicionId)
    await cerrarTemporada(temporadaId, true)

    expect(await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, null, DATOS_EXTERNO))).toMatchObject({
      ok: false,
      error: expect.stringContaining('cerrada'),
    })
    expect(await accionComo('admin', () => quitarParticipanteLiga(participante.id))).toMatchObject({ ok: false, error: expect.stringContaining('cerrada') })
    await cerrarTemporada(temporadaId, false)
  })

  it('el director técnico puede; el entrenador no', async () => {
    const { edicionId } = await crearEdicion()
    expect(await accionComo('directorTecnico', () => guardarParticipanteExternoLiga(edicionId, null, DATOS_EXTERNO))).toEqual({ ok: true })
    expect(await accionComo('entrenadorPrincipal', () => guardarParticipanteExternoLiga(edicionId, null, { nombre: 'Club X 2', clubNombre: 'Club X' }))).toMatchObject({
      ok: false,
      error: expect.stringContaining('No tienes permiso'),
    })
    expect(await participantes(edicionId)).toHaveLength(1)
  })

  it('un identificador que no es un uuid se rechaza', async () => {
    expect(await accionComo('admin', () => quitarParticipanteLiga('no-es-uuid'))).toMatchObject({ ok: false })
  })
})

describe('pabellones', () => {
  it('añade un pabellón del club con sus canchas reales, leídas en vivo', async () => {
    const { edicionId } = await crearEdicion()
    const pabellon = await crearPabellon(['Pista A', 'Pista B'])

    expect(await accionComo('admin', () => anadirPabellonDelClubLiga(edicionId, pabellon.id, pabellon.canchas[0], pabellon.canchas[1]))).toEqual({ ok: true })

    const [fila] = await pabellones(edicionId)
    expect(fila).toMatchObject({ nombre: pabellon.nombre, canchas: ['Pista A', 'Pista B'], pabellonId: pabellon.id, delClub: true })

    await admin.from('pabellones').update({ nombre: `${pabellon.nombre} renombrado` }).eq('id', pabellon.id)
    expect((await pabellones(edicionId))[0].nombre).toBe(`${pabellon.nombre} renombrado`)
  })

  it('en el del club la segunda cancha es opcional, pero deben ser del pabellón y distintas', async () => {
    const { edicionId } = await crearEdicion()
    const unico = await crearPabellon(['Pista única'])
    const otro = await crearPabellon(['Otra pista'])

    expect(await accionComo('admin', () => anadirPabellonDelClubLiga(edicionId, unico.id, unico.canchas[0], null))).toEqual({ ok: true })
    expect((await pabellones(edicionId))[0].canchas).toEqual(['Pista única'])

    expect(await accionComo('admin', () => anadirPabellonDelClubLiga(edicionId, otro.id, unico.canchas[0], null))).toMatchObject({
      ok: false,
      error: 'Las canchas deben ser del pabellón elegido.',
    })
    expect(await accionComo('admin', () => anadirPabellonDelClubLiga(edicionId, otro.id, otro.canchas[0], otro.canchas[0]))).toMatchObject({ ok: false })
    expect(await accionComo('admin', () => anadirPabellonDelClubLiga(edicionId, unico.id, unico.canchas[0], null))).toEqual({
      ok: false,
      error: 'Ese pabellón ya está en la liga.',
    })
  })

  it('el externo existe solo en la liga: no aparece en pabellones ni se ofrece como del club', async () => {
    const { edicionId } = await crearEdicion()
    const nombre = `Pabellón externo ${randomUUID()}`

    expect(await accionComo('admin', () => guardarPabellonExternoLiga(edicionId, null, { ...DATOS_PABELLON, nombre }))).toEqual({ ok: true })

    expect(await pabellones(edicionId)).toMatchObject([
      { nombre, direccion: 'Calle Mayor 1', canchas: ['Cancha 1', 'Cancha 2'], pabellonId: null, delClub: false },
    ])
    const { rows } = await conTransaccionPropietario((client) => client.query('select 1 from pabellones where nombre = $1', [nombre]))
    expect(rows).toHaveLength(0)
    const delClub = await conTransaccionPropietario((client) => obtenerPabellonesDelClub(client))
    expect(delClub.map((p) => p.nombre)).not.toContain(nombre)
  })

  it('valida el externo, no repite nombre y se puede editar', async () => {
    const { edicionId } = await crearEdicion()

    expect(await accionComo('admin', () => guardarPabellonExternoLiga(edicionId, null, { ...DATOS_PABELLON, direccion: '' }))).toMatchObject({
      ok: false,
      errores: { direccion: expect.any(String) },
    })
    expect(await accionComo('admin', () => guardarPabellonExternoLiga(edicionId, null, DATOS_PABELLON))).toEqual({ ok: true })
    expect(await accionComo('admin', () => guardarPabellonExternoLiga(edicionId, null, { ...DATOS_PABELLON, nombre: 'pabellón norte' }))).toEqual({
      ok: false,
      error: 'Ya hay un pabellón de la liga con ese nombre.',
    })

    const [fila] = await pabellones(edicionId)
    expect(await accionComo('admin', () => guardarPabellonExternoLiga(edicionId, fila.id, { ...DATOS_PABELLON, cancha1Nombre: 'Pista Central' }))).toEqual({ ok: true })
    expect((await pabellones(edicionId))[0].canchas).toEqual(['Pista Central', 'Cancha 2'])
  })

  it('quita un pabellón de la liga sin borrar el del club, que no se borra mientras esté en una liga', async () => {
    const { edicionId } = await crearEdicion()
    const pabellon = await crearPabellon(['Pista A'])
    await accionComo('admin', () => anadirPabellonDelClubLiga(edicionId, pabellon.id, pabellon.canchas[0], null))
    const [fila] = await pabellones(edicionId)

    await expect(conTransaccionPropietario((client) => client.query('delete from pabellones where id = $1', [pabellon.id]))).rejects.toMatchObject({
      code: '23503',
    })

    expect(await accionComo('admin', () => quitarPabellonDeLiga(fila.id))).toEqual({ ok: true })
    expect(await pabellones(edicionId)).toHaveLength(0)
    const { rows } = await conTransaccionPropietario((client) => client.query('select 1 from pabellones where id = $1', [pabellon.id]))
    expect(rows).toHaveLength(1)
  })

  it('una temporada cerrada no admite cambios y el entrenador no puede', async () => {
    const { edicionId, temporadaId } = await crearEdicion()

    expect(await accionComo('entrenadorPrincipal', () => guardarPabellonExternoLiga(edicionId, null, DATOS_PABELLON))).toMatchObject({
      ok: false,
      error: expect.stringContaining('No tienes permiso'),
    })
    await cerrarTemporada(temporadaId, true)
    expect(await accionComo('admin', () => guardarPabellonExternoLiga(edicionId, null, DATOS_PABELLON))).toMatchObject({
      ok: false,
      error: expect.stringContaining('cerrada'),
    })
    await cerrarTemporada(temporadaId, false)
  })
})

describe('cascada', () => {
  it('borrar la edición arrastra sus participantes y pabellones', async () => {
    const { edicionId, ligaId, temporadaId } = await crearEdicion()
    await accionComo('admin', () => guardarParticipanteExternoLiga(edicionId, null, DATOS_EXTERNO))
    await accionComo('admin', () => guardarPabellonExternoLiga(edicionId, null, DATOS_PABELLON))

    await conTransaccionPropietario((client) =>
      client.query('delete from liga_ediciones where proveedor_id = $1 and temporada_id = $2', [ligaId, temporadaId])
    )

    expect(await participantes(edicionId)).toHaveLength(0)
    expect(await pabellones(edicionId)).toHaveLength(0)
  })
})

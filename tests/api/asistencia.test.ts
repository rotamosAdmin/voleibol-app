import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { POST } from '@/app/api/deportistas/asistencia/route'
import { crearSesion } from '@/lib/auth/sesion'
import { construirCookieSesion, peticionSinSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza, borrarFamiliaDePrueba } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function crearEquipoDePrueba(): Promise<string> {
  const id = randomUUID()
  await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}` })
  limpieza.equipo(id)
  return id
}

async function crearEventoDePrueba(equipoId: string): Promise<string> {
  const { data, error } = await admin
    .from('eventos')
    .insert({ tipo: 'entrenamiento', equipo_id: equipoId, fecha_hora: new Date().toISOString() })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el evento de prueba: ${error?.message}`)
  return data.id as string
}

async function peticionComoDeportista<T>(
  equipoId: string,
  handler: (request: Request) => Promise<T>,
  body: unknown
): Promise<T> {
  const usuarioId = await crearPerfilDePrueba(`deportista-${randomUUID()}@test.local`, { rol: 'deportista' })
  limpieza.usuario(usuarioId)
  const { data: usuario } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  await admin.from('equipo_deportistas').insert({ persona_id: usuario!.persona_id, equipo_id: equipoId })

  const token = await crearSesion(usuarioId)
  const request = new Request('http://localhost/api/deportistas/asistencia', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return almacenCookiePeticion.run(construirCookieSesion(token), () => handler(request))
}

describe('POST /api/deportistas/asistencia', () => {
  it('un deportista de ese equipo puede confirmar asistencia', async () => {
    const equipoId = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoId)

    const response = await peticionComoDeportista(equipoId, POST, { eventoId, estado: 'confirmado' })

    expect(response.status).toBe(200)
    const cuerpo = await response.json()
    expect(cuerpo.respuesta.estado).toBe('confirmado')

    const { data: fila } = await admin.from('asistencias_evento').select('estado').eq('evento_id', eventoId).maybeSingle()
    expect(fila?.estado).toBe('confirmado')
  })

  it('un deportista ajeno al equipo no puede registrar asistencia', async () => {
    const equipoDelEvento = await crearEquipoDePrueba()
    const otroEquipo = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoDelEvento)

    const response = await peticionComoDeportista(otroEquipo, POST, { eventoId, estado: 'confirmado' })

    expect(response.status).toBe(403)
  })

  it('rechaza un estado no válido', async () => {
    const equipoId = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoId)

    const response = await peticionComoDeportista(equipoId, POST, { eventoId, estado: 'lo-que-sea' })

    expect(response.status).toBe(400)
  })

  it('sin sesión no se puede registrar asistencia', async () => {
    const response = await peticionSinSesion(POST, {
      method: 'POST',
      body: { eventoId: randomUUID(), estado: 'confirmado' },
    })

    expect(response.status).toBe(401)
  })
})

describe('POST /api/deportistas/asistencia — el tutor responde por un hijo (feature #580)', () => {
  const familias: string[] = []
  afterAll(async () => {
    for (const id of familias) await borrarFamiliaDePrueba(id)
  })

  // Tutor con familia y, si `vincularHijo`, un hijo sin cuenta en `equipoId`.
  async function peticionComoTutor(equipoId: string, body: (hijoId: string) => unknown, vincularHijo = true) {
    const tutorId = await crearPerfilDePrueba(`tutor-580-${randomUUID()}@test.local`, { rol: 'tutor' })
    limpieza.usuario(tutorId)
    const { data: tutor } = await admin.from('usuarios').select('persona_id').eq('id', tutorId).single()
    const { data: familia } = await admin.from('familias').insert({}).select('id').single()
    familias.push(familia!.id)
    await admin.from('familia_tutores').insert({ familia_id: familia!.id, persona_id: tutor!.persona_id, es_contacto_principal: true })

    const { data: hijo } = await admin
      .from('personas')
      .insert({ primer_apellido: '', nombre_pila: `Hijo de prueba ${randomUUID()}`, fecha_nacimiento: '2016-05-01' })
      .select('id')
      .single()
    limpieza.persona(hijo!.id)
    await admin.from('equipo_deportistas').insert({ persona_id: hijo!.id, equipo_id: equipoId })
    if (vincularHijo) await admin.from('familiares_deportista').insert({ familia_id: familia!.id, persona_deportista_id: hijo!.id })

    const token = await crearSesion(tutorId)
    const request = new Request('http://localhost/api/deportistas/asistencia', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body(hijo!.id)),
    })
    const response = await almacenCookiePeticion.run(construirCookieSesion(token), () => POST(request))
    return { response, hijoId: hijo!.id as string, tutorId }
  }

  it('confirma la asistencia de un hijo vinculado', async () => {
    const equipoId = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoId)

    const { response, hijoId, tutorId } = await peticionComoTutor(equipoId, (deportistaId) => ({ eventoId, estado: 'confirmado', deportistaId }))

    expect(response.status).toBe(200)
    const { data: fila } = await admin
      .from('asistencias_evento')
      .select('deportista_id, respondido_por')
      .eq('evento_id', eventoId)
      .maybeSingle()
    expect(fila).toEqual({ deportista_id: hijoId, respondido_por: tutorId })
  })

  it('no puede responder por un deportista que no es de su familia', async () => {
    const equipoId = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoId)

    const { response } = await peticionComoTutor(equipoId, (deportistaId) => ({ eventoId, estado: 'confirmado', deportistaId }), false)

    expect(response.status).toBe(403)
  })

  it('rechaza un deportistaId que no es un uuid', async () => {
    const equipoId = await crearEquipoDePrueba()
    const eventoId = await crearEventoDePrueba(equipoId)

    const { response } = await peticionComoTutor(equipoId, () => ({ eventoId, estado: 'confirmado', deportistaId: 'no-es-un-uuid' }))

    expect(response.status).toBe(400)
  })
})

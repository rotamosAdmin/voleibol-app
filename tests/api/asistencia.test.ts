import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { POST } from '@/app/api/deportistas/asistencia/route'
import { crearSesion } from '@/lib/auth/sesion'
import { construirCookieSesion, peticionSinSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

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

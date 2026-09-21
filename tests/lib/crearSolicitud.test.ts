import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { crearSolicitud } from '@/lib/operaciones/crearSolicitud'
import { crearSesion } from '@/lib/auth/sesion'
import { accionComo, construirCookieSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, borrarUsuarioDePrueba, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
const usuariosCreados: string[] = []
afterAll(async () => {
  await limpieza.limpiar()
  for (const id of usuariosCreados) await borrarUsuarioDePrueba(id)
})

// Feature #335 (Fase 4, análisis #290): segundo tipo de "operaciones" que se
// crea fuera de /admin (tras incidencia). Solo entrenador o tutor puede
// solicitar (confirmado con el usuario) — mismo patrón "usuario creado al
// vuelo" que tests/lib/paginaCalendarioJugadorFamilia.test.ts para el tutor,
// ya que no hay ningún tutor en tests/setup/seedUsuarios.ts.
async function comoPersonaDePrueba<T>(usuarioId: string, accion: () => Promise<T>): Promise<T> {
  const token = await crearSesion(usuarioId)
  return almacenCookiePeticion.run(construirCookieSesion(token), accion)
}

async function crearTutorDePrueba(): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`tutor-${randomUUID()}@test.local`, { rol: 'tutor' })
  usuariosCreados.push(usuarioId)
  return usuarioId
}

async function crearJugadorDePrueba(): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`jugador-${randomUUID()}@test.local`, { rol: 'jugador' })
  usuariosCreados.push(usuarioId)
  return usuarioId
}

describe('crearSolicitud', () => {
  it('un entrenador puede enviar una solicitud, con área fija y sin prioridad', async () => {
    const resultado = await accionComo('entrenadorPrincipal', () => crearSolicitud('Cambio de entrenamiento del martes'))
    expect(resultado).toEqual({ ok: true })

    const { data } = await admin
      .from('operaciones')
      .select('id, tipo, estado, area_responsable, prioridad, descripcion, creador_id')
      .eq('descripcion', 'Cambio de entrenamiento del martes')
      .single()
    if (data) limpieza.operacion(data.id as string)

    expect(data?.tipo).toBe('solicitud')
    expect(data?.estado).toBe('abierta')
    expect(data?.area_responsable).toBe('Dirección Técnica')
    expect(data?.prioridad).toBeNull()
  })

  it('un tutor puede enviar una solicitud', async () => {
    const tutorId = await crearTutorDePrueba()

    const resultado = await comoPersonaDePrueba(tutorId, () => crearSolicitud('Duda sobre el calendario de mi hijo'))
    expect(resultado).toEqual({ ok: true })

    const { data } = await admin
      .from('operaciones')
      .select('id, tipo, creador_id')
      .eq('descripcion', 'Duda sobre el calendario de mi hijo')
      .single()
    if (data) limpieza.operacion(data.id as string)

    expect(data?.tipo).toBe('solicitud')
    expect(data?.creador_id).toBe(tutorId)
  })

  it('un jugador (ni entrenador ni tutor) NO puede enviar una solicitud', async () => {
    const jugadorId = await crearJugadorDePrueba()

    const resultado = await comoPersonaDePrueba(jugadorId, () => crearSolicitud('Solicitud no permitida'))
    expect(resultado).toEqual({ ok: false, error: 'Solo un entrenador o un tutor puede enviar una solicitud.' })

    const { data } = await admin.from('operaciones').select('id').eq('descripcion', 'Solicitud no permitida').maybeSingle()
    expect(data).toBeNull()
  })

  it('un admin (sin rol entrenador ni tutor) tampoco puede enviarla', async () => {
    const resultado = await accionComo('admin', () => crearSolicitud('Solicitud desde admin'))
    expect(resultado).toEqual({ ok: false, error: 'Solo un entrenador o un tutor puede enviar una solicitud.' })
  })

  it('con descripción vacía, devuelve error y no crea nada', async () => {
    const resultado = await accionComo('entrenadorPrincipal', () => crearSolicitud('   '))
    expect(resultado).toEqual({ ok: false, error: 'Describe la solicitud.' })
  })

  it('sin sesión de usuario devuelve "No autenticado"', async () => {
    const resultado = await almacenCookiePeticion.run('', () => crearSolicitud('Solicitud sin sesión'))
    expect(resultado).toEqual({ ok: false, error: 'No autenticado' })
  })
})

import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { crearSolicitud } from '@/lib/operaciones/crearSolicitud'
import { crearSesion } from '@/lib/auth/sesion'
import { crearPartido, type DatosPartido } from '@/app/admin/temporadas/partidosActions'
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

const CANCHA_SEED_ID = '00000000-0000-0000-0000-000000000002'
const PABELLON_SEED_ID = '00000000-0000-0000-0000-000000000001'

async function idPerfilPorEmail(email: string): Promise<string> {
  const { data, error } = await admin.from('usuarios').select('id').eq('email', email).single()
  if (error || !data) throw new Error(`No se encontró el perfil de "${email}": ${error?.message}`)
  return data.id as string
}

async function crearEquipoDePrueba(): Promise<string> {
  const nombre = `Equipo de prueba ${randomUUID()}`
  const { data, error } = await admin.from('equipos').insert({ nombre }).select('id').single()
  if (error || !data) throw new Error(`No se pudo crear el equipo de prueba: ${error?.message}`)
  return limpieza.equipo(data.id as string)
}

async function crearPartidoDePrueba(entrenadorId: string | null, estado?: string): Promise<string> {
  const equipoId = await crearEquipoDePrueba()
  const datos: DatosPartido = {
    equipoId,
    rival: `Rival de prueba ${randomUUID()}`,
    fechaHoraISO: '2030-10-05T18:00:00+02:00',
    esLocal: true,
    ocupacion: { pabellonId: PABELLON_SEED_ID, canchaIds: [CANCHA_SEED_ID] },
    lugar: null,
    direccion: null,
    jornada: null,
    competicion: null,
    entrenadorId,
  }
  const resultado = await accionComo('admin', () => crearPartido(datos))
  if (!resultado.ok) throw new Error('No se pudo crear el partido de prueba: ' + resultado.error)

  const { data: evento } = await admin.from('eventos').select('id').eq('equipo_id', equipoId).single()
  const { data: partido } = await admin.from('partidos').select('id').eq('evento_id', evento!.id).single()
  const partidoId = partido!.id as string
  if (estado) await admin.from('partidos').update({ estado }).eq('id', partidoId)
  return partidoId
}

// Feature #335 (Fase 4, análisis #290): segundo tipo de "operaciones" que se
// crea fuera de /admin (tras incidencia). Solo entrenador o tutor puede
// solicitar (confirmado con el usuario) — mismo patrón "usuario creado al
// vuelo" que tests/lib/paginaCalendarioDeportistaFamilia.test.ts para el tutor,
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

async function crearDeportistaDePrueba(): Promise<string> {
  const usuarioId = await crearPerfilDePrueba(`deportista-${randomUUID()}@test.local`, { rol: 'deportista' })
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

  it('un deportista (ni entrenador ni tutor) NO puede enviar una solicitud', async () => {
    const deportistaId = await crearDeportistaDePrueba()

    const resultado = await comoPersonaDePrueba(deportistaId, () => crearSolicitud('Solicitud no permitida'))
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

// Issue #347 (Fase 5 del análisis #239): origen "partido" — además de crear
// la operación, mueve partidos.estado a 'solicitud_aplazamiento'.
describe('crearSolicitud — origen "partido" (issue #347)', () => {
  it('el entrenador dueño del partido puede solicitar el aplazamiento: crea la operación y mueve el estado', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const partidoId = await crearPartidoDePrueba(idPrincipal)

    const resultado = await accionComo('entrenadorPrincipal', () =>
      crearSolicitud('No podemos jugar por lesiones', partidoId)
    )
    expect(resultado).toEqual({ ok: true })

    const { data: operacion } = await admin
      .from('operaciones')
      .select('id, tipo, partido_id, descripcion')
      .eq('descripcion', 'No podemos jugar por lesiones')
      .single()
    if (operacion) limpieza.operacion(operacion.id as string)
    expect(operacion?.tipo).toBe('solicitud')
    expect(operacion?.partido_id).toBe(partidoId)

    const { data: partido } = await admin.from('partidos').select('estado').eq('id', partidoId).single()
    expect(partido?.estado).toBe('solicitud_aplazamiento')
  })

  it('un entrenador ajeno al partido NO puede solicitar su aplazamiento', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const partidoId = await crearPartidoDePrueba(idPrincipal)

    const resultado = await accionComo('entrenadorAjeno', () => crearSolicitud('Solicitud no autorizada', partidoId))
    expect(resultado).toEqual({
      ok: false,
      error: 'No se ha podido enviar la solicitud: No tienes permiso para solicitar el aplazamiento de este partido.',
    })

    const { data: partido } = await admin.from('partidos').select('estado').eq('id', partidoId).single()
    expect(partido?.estado).toBe('pendiente_programacion')
  })

  it('un partido ya aplazado NO admite una nueva solicitud', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const partidoId = await crearPartidoDePrueba(idPrincipal, 'aplazado')

    const resultado = await accionComo('entrenadorPrincipal', () => crearSolicitud('Otra vez, por favor', partidoId))
    expect(resultado).toEqual({
      ok: false,
      error: 'No se ha podido enviar la solicitud: Este partido ya no admite una solicitud de aplazamiento.',
    })
  })

  it('feature #587: el segundo entrenador del equipo también puede pedir el aplazamiento', async () => {
    const idPrincipal = await idPerfilPorEmail('principal@test.local')
    const idSecundario = await idPerfilPorEmail('secundario@test.local')
    const partidoId = await crearPartidoDePrueba(idPrincipal)
    const { data: partido } = await admin.from('partidos').select('evento_id').eq('id', partidoId).single()
    const { data: evento } = await admin.from('eventos').select('equipo_id').eq('id', partido!.evento_id).single()
    await admin.from('equipos').update({ entrenador_secundario_id: idSecundario }).eq('id', evento!.equipo_id)

    const resultado = await accionComo('entrenadorSecundario', () => crearSolicitud('Coincide con un torneo', partidoId))
    expect(resultado).toEqual({ ok: true })

    const { data: actualizado } = await admin.from('partidos').select('estado').eq('id', partidoId).single()
    expect(actualizado?.estado).toBe('solicitud_aplazamiento')
  })
})

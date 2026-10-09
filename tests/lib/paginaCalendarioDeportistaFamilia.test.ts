import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import PaginaCalendarioDeportista from '@/app/deportista/calendario/page'
import PaginaCalendarioFamilia from '@/app/familia/calendario/page'
import { crearSesion } from '@/lib/auth/sesion'
import { construirCookieSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, borrarUsuarioDePrueba, crearPerfilDePrueba } from '../setup/seedUsuarios'
import { contieneTexto } from '../setup/contieneTexto'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'

const limpieza = registroDeLimpieza()
const usuariosCreados: string[] = []
afterAll(async () => {
  await limpieza.limpiar()
  for (const id of usuariosCreados) await borrarUsuarioDePrueba(id)
})

async function comoPersonaDePrueba<T>(usuarioId: string, accion: () => Promise<T>): Promise<T> {
  const token = await crearSesion(usuarioId)
  return almacenCookiePeticion.run(construirCookieSesion(token), accion)
}

async function crearDeportistaDePrueba(): Promise<{ usuarioId: string; personaId: string }> {
  const email = `deportista-${randomUUID()}@test.local`
  const usuarioId = await crearPerfilDePrueba(email, { rol: 'deportista' })
  usuariosCreados.push(usuarioId)
  const { data } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  return { usuarioId, personaId: data!.persona_id as string }
}

async function crearTutorDePrueba(): Promise<{ usuarioId: string; personaId: string }> {
  const email = `tutor-${randomUUID()}@test.local`
  const usuarioId = await crearPerfilDePrueba(email, { rol: 'tutor' })
  usuariosCreados.push(usuarioId)
  const { data } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  return { usuarioId, personaId: data!.persona_id as string }
}

/** Un hijo no necesita login propio — solo persona + rol deportista (igual que tests/lib/obtenerHijosFamilia.test.ts). */
async function crearHijoDePrueba(): Promise<string> {
  const { data: persona, error } = await admin
    .from('personas')
    .insert({ primer_apellido: '', nombre_pila: `Hijo de prueba ${randomUUID()}` })
    .select('id')
    .single()
  if (error || !persona) throw new Error(`No se pudo crear la persona de prueba: ${error?.message}`)
  limpieza.persona(persona.id)
  await admin.from('persona_roles').insert({ persona_id: persona.id, rol: 'deportista' })
  return persona.id as string
}

async function crearCanchaDePrueba(): Promise<string> {
  const pabellonId = randomUUID()
  const canchaId = randomUUID()
  await admin.from('pabellones').insert({ id: pabellonId, nombre: `Pabellón de prueba ${pabellonId}` })
  await admin.from('canchas').insert({ id: canchaId, pabellon_id: pabellonId, nombre: `Cancha de prueba ${canchaId}` })
  limpieza.pabellon(pabellonId)
  return canchaId
}

async function crearEquipoConHorario(nombre: string): Promise<string> {
  const canchaId = await crearCanchaDePrueba()
  const equipoId = randomUUID()
  await admin.from('equipos').insert({ id: equipoId, nombre })
  limpieza.equipo(equipoId)
  await admin.from('horarios_planificados').insert({
    equipo_id: equipoId,
    cancha_id: canchaId,
    dia_semana: 1,
    hora_inicio: '10:00',
    duracion_minutos: 90,
    vigente_desde: '2020-01-01',
  })
  return equipoId
}

describe('PaginaCalendarioDeportista', () => {
  it('sin equipos, muestra el EmptyState de "sin equipo"', async () => {
    const { usuarioId } = await crearDeportistaDePrueba()

    const elemento = await comoPersonaDePrueba(usuarioId, () =>
      PaginaCalendarioDeportista({ searchParams: Promise.resolve({}) })
    )

    expect(contieneTexto(elemento, 'Sin equipo todavía')).toBe(true)
  })

  it('con un equipo con horario, muestra el entrenamiento en el calendario', async () => {
    const { usuarioId, personaId } = await crearDeportistaDePrueba()
    const nombreEquipo = `Equipo deportista ${randomUUID()}`
    const equipoId = await crearEquipoConHorario(nombreEquipo)
    await admin.from('equipo_deportistas').insert({ persona_id: personaId, equipo_id: equipoId })

    const elemento = await comoPersonaDePrueba(usuarioId, () =>
      PaginaCalendarioDeportista({ searchParams: Promise.resolve({}) })
    )

    expect(contieneTexto(elemento, nombreEquipo)).toBe(true)
  })
})

describe('PaginaCalendarioFamilia', () => {
  it('sin hijos vinculados, muestra el EmptyState de "sin hijos"', async () => {
    const { usuarioId } = await crearTutorDePrueba()

    const elemento = await comoPersonaDePrueba(usuarioId, () =>
      PaginaCalendarioFamilia({ searchParams: Promise.resolve({}) })
    )

    expect(contieneTexto(elemento, 'Sin hijos vinculados')).toBe(true)
  })

  it('con un hijo con equipo y horario, muestra el entrenamiento en el calendario', async () => {
    const { usuarioId: tutorUsuarioId, personaId: tutorPersonaId } = await crearTutorDePrueba()
    const hijoPersonaId = await crearHijoDePrueba()
    const nombreEquipo = `Equipo hijo ${randomUUID()}`
    const equipoId = await crearEquipoConHorario(nombreEquipo)
    await admin.from('equipo_deportistas').insert({ persona_id: hijoPersonaId, equipo_id: equipoId })

    const { data: familia } = await admin.from('familias').insert({}).select('id').single()
    limpieza.familia(familia!.id)
    await admin.from('familia_tutores').insert({ familia_id: familia!.id, persona_id: tutorPersonaId, es_contacto_principal: true })
    await admin.from('familiares_deportista').insert({ familia_id: familia!.id, persona_deportista_id: hijoPersonaId })

    const elemento = await comoPersonaDePrueba(tutorUsuarioId, () =>
      PaginaCalendarioFamilia({ searchParams: Promise.resolve({}) })
    )

    expect(contieneTexto(elemento, nombreEquipo)).toBe(true)
  })
})

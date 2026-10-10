import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import PaginaPartidosEntrenador from '@/app/entrenador/partido/page'
import PaginaClasificacionAdmin from '@/app/admin/partidos/clasificacion/page'
import PaginaDeportista from '@/app/deportista/page'
import PaginaFamilia from '@/app/familia/page'
import { crearSesion } from '@/lib/auth/sesion'
import { construirCookieSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin, borrarUsuarioDePrueba, crearPerfilDePrueba, idDeUsuarioDePrueba } from '../setup/seedUsuarios'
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

async function crearEquipoDePrueba(nombre: string, overrides: Record<string, unknown> = {}): Promise<string> {
  const equipoId = randomUUID()
  await admin.from('equipos').insert({ id: equipoId, nombre, ...overrides })
  limpieza.equipo(equipoId)
  return equipoId
}

// Sembrado por la migración de la #357 — mismo helper que tests/lib/CompetitionService.test.ts.
async function obtenerProveedorManualId(): Promise<string> {
  const { data, error } = await admin.from('proveedores_competicion').select('id').eq('code', 'manual').single()
  if (error || !data) throw new Error(`No se pudo obtener el proveedor 'manual' sembrado: ${error?.message}`)
  return data.id as string
}

async function crearCompeticionConClasificacion(
  equipoId: string,
  competicionEtiqueta: string,
  filas: { equipoNombre: string; equipoId?: string | null; posicion: number; puntos: number }[]
): Promise<void> {
  const proveedorId = await obtenerProveedorManualId()
  const { data: competicion, error } = await admin
    .from('competiciones')
    .insert({ equipo_id: equipoId, proveedor_id: proveedorId, external_id: `manual-${randomUUID()}`, nombre: competicionEtiqueta })
    .select('id')
    .single()
  if (error || !competicion) throw new Error(`No se pudo crear la competición de prueba: ${error?.message}`)
  limpieza.competicion(competicion.id as string)

  for (const fila of filas) {
    const { error: errorFila } = await admin.from('clasificaciones').insert({
      competicion_id: competicion.id,
      equipo_nombre: fila.equipoNombre,
      equipo_id: fila.equipoId ?? null,
      posicion: fila.posicion,
      puntos: fila.puntos,
      partidos_jugados: fila.posicion + 3,
      partidos_ganados: fila.posicion + 1,
      partidos_perdidos: 1,
    })
    if (errorFila) throw new Error(`No se pudo insertar la fila de clasificación de prueba: ${errorFila.message}`)
  }
}

// Feature #704: la clasificación de sus equipos va en la columna derecha
// del módulo Partidos (`PartidosExplorer`), sin pestaña propia.
describe('PaginaPartidosEntrenador — clasificación de la columna derecha', () => {
  it('sin equipos a su cargo, no pasa ninguna clasificación', async () => {
    const email = `entrenador-${randomUUID()}@test.local`
    const usuarioId = await crearPerfilDePrueba(email, { rol: 'entrenador' })
    usuariosCreados.push(usuarioId)

    const elemento = await comoPersonaDePrueba(usuarioId, () => PaginaPartidosEntrenador({ searchParams: Promise.resolve({}) }))

    expect(contieneTexto(elemento, 'Liga')).toBe(false)
  })

  it('con un equipo a su cargo y clasificación sincronizada, la pasa con el nombre del equipo', async () => {
    const email = `entrenador-${randomUUID()}@test.local`
    const usuarioId = await crearPerfilDePrueba(email, { rol: 'entrenador' })
    usuariosCreados.push(usuarioId)
    const nombreEquipo = `Equipo entrenador ${randomUUID()}`
    const equipoId = await crearEquipoDePrueba(nombreEquipo, { entrenador_principal_id: usuarioId })
    await crearCompeticionConClasificacion(equipoId, 'Liga entrenador', [
      { equipoNombre: `Rival ${randomUUID()}`, posicion: 1, puntos: 12 },
      { equipoNombre: nombreEquipo, equipoId, posicion: 2, puntos: 10 },
    ])

    const elemento = await comoPersonaDePrueba(usuarioId, () => PaginaPartidosEntrenador({ searchParams: Promise.resolve({}) }))

    expect(contieneTexto(elemento, 'Liga entrenador')).toBe(true)
    expect(contieneTexto(elemento, nombreEquipo)).toBe(true)
  })
})

describe('PaginaClasificacionAdmin — pestaña Clasificación', () => {
  it('muestra las clasificaciones de los equipos de la temporada activa y no las de otra temporada', async () => {
    // Sin temporada_id: por defecto, la activa (temporada_activa_id()).
    const nombreActivo = `Equipo temporada activa ${randomUUID()}`
    const equipoActivo = await crearEquipoDePrueba(nombreActivo)
    await crearCompeticionConClasificacion(equipoActivo, 'Liga temporada activa', [
      { equipoNombre: nombreActivo, equipoId: equipoActivo, posicion: 1, puntos: 9 },
    ])

    const idTemporadaInactiva = randomUUID()
    await admin.from('temporadas').insert({
      id: idTemporadaInactiva,
      nombre: `Temporada de prueba ${idTemporadaInactiva}`,
      fecha_inicio: '2000-09-01',
      fecha_fin: '2001-06-30',
      activa: false,
    })
    limpieza.temporada(idTemporadaInactiva)
    const equipoInactivo = await crearEquipoDePrueba(`Equipo temporada inactiva ${randomUUID()}`, { temporada_id: idTemporadaInactiva })
    await crearCompeticionConClasificacion(equipoInactivo, 'Liga de otra temporada', [{ equipoNombre: 'Otro', posicion: 1, puntos: 3 }])

    const idAdmin = await idDeUsuarioDePrueba('admin')
    const elemento = await comoPersonaDePrueba(idAdmin, () => PaginaClasificacionAdmin())

    expect(contieneTexto(elemento, 'Liga temporada activa')).toBe(true)
    expect(contieneTexto(elemento, nombreActivo)).toBe(true)
    expect(contieneTexto(elemento, 'Liga de otra temporada')).toBe(false)
  })
})

describe('PaginaDeportista — bloque Posición', () => {
  it('con equipo pero sin competición enlazada, no filtra ningún nombre de competición', async () => {
    const email = `deportista-${randomUUID()}@test.local`
    const usuarioId = await crearPerfilDePrueba(email, { rol: 'deportista' })
    usuariosCreados.push(usuarioId)
    const { data: usuario } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
    const equipoId = await crearEquipoDePrueba(`Equipo deportista ${randomUUID()}`)
    await admin.from('equipo_deportistas').insert({ persona_id: usuario!.persona_id, equipo_id: equipoId })

    const elemento = await comoPersonaDePrueba(usuarioId, () => PaginaDeportista())

    // El EmptyState "Clasificación no disponible" de `ClasificacionCard`
    // (issue #442, integrada en `/deportista` por la #433) no es visible
    // para `contieneTexto` — no renderiza componentes de función, ver
    // tests/setup/contieneTexto.ts — así que esa cobertura vive en
    // tests/components/ClasificacionCard.test.tsx. Aquí solo se comprueba
    // que no se filtra ningún nombre de competición cuando no hay ninguna.
    expect(contieneTexto(elemento, 'Liga')).toBe(false)
  })

  it('con clasificación sincronizada, la muestra', async () => {
    const email = `deportista-${randomUUID()}@test.local`
    const usuarioId = await crearPerfilDePrueba(email, { rol: 'deportista' })
    usuariosCreados.push(usuarioId)
    const { data: usuario } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
    const nombreEquipo = `Equipo deportista ${randomUUID()}`
    const equipoId = await crearEquipoDePrueba(nombreEquipo)
    await admin.from('equipo_deportistas').insert({ persona_id: usuario!.persona_id, equipo_id: equipoId })
    await crearCompeticionConClasificacion(equipoId, 'Liga deportista', [
      { equipoNombre: nombreEquipo, equipoId, posicion: 4, puntos: 6 },
    ])

    const elemento = await comoPersonaDePrueba(usuarioId, () => PaginaDeportista())

    expect(contieneTexto(elemento, 'Liga deportista')).toBe(true)
  })
})

describe('PaginaFamilia — bloque Clasificación simplificada', () => {
  it('un hijo sin competición enlazada no muestra ningún bloque de clasificación', async () => {
    const email = `tutor-${randomUUID()}@test.local`
    const tutorUsuarioId = await crearPerfilDePrueba(email, { rol: 'tutor' })
    usuariosCreados.push(tutorUsuarioId)
    const { data: tutor } = await admin.from('usuarios').select('persona_id').eq('id', tutorUsuarioId).single()

    const { data: hijo, error } = await admin
      .from('personas')
      .insert({ primer_apellido: '', nombre_pila: `Hijo de prueba ${randomUUID()}` })
      .select('id')
      .single()
    if (error || !hijo) throw new Error(`No se pudo crear la persona de prueba: ${error?.message}`)
    limpieza.persona(hijo.id)
    await admin.from('persona_roles').insert({ persona_id: hijo.id, rol: 'deportista' })

    const equipoId = await crearEquipoDePrueba(`Equipo hijo ${randomUUID()}`)
    await admin.from('equipo_deportistas').insert({ persona_id: hijo.id, equipo_id: equipoId })

    const { data: familia } = await admin.from('familias').insert({}).select('id').single()
    limpieza.familia(familia!.id)
    await admin.from('familia_tutores').insert({ familia_id: familia!.id, persona_id: tutor!.persona_id, es_contacto_principal: true })
    await admin.from('familiares_deportista').insert({ familia_id: familia!.id, persona_deportista_id: hijo.id })

    const elemento = await comoPersonaDePrueba(tutorUsuarioId, () => PaginaFamilia())

    expect(contieneTexto(elemento, 'Sin clasificación')).toBe(false)
  })

  it('con clasificación sincronizada, muestra el bloque simplificado (solo posición y puntos)', async () => {
    const email = `tutor-${randomUUID()}@test.local`
    const tutorUsuarioId = await crearPerfilDePrueba(email, { rol: 'tutor' })
    usuariosCreados.push(tutorUsuarioId)
    const { data: tutor } = await admin.from('usuarios').select('persona_id').eq('id', tutorUsuarioId).single()

    const { data: hijo, error } = await admin
      .from('personas')
      .insert({ primer_apellido: '', nombre_pila: `Hijo de prueba ${randomUUID()}` })
      .select('id')
      .single()
    if (error || !hijo) throw new Error(`No se pudo crear la persona de prueba: ${error?.message}`)
    limpieza.persona(hijo.id)
    await admin.from('persona_roles').insert({ persona_id: hijo.id, rol: 'deportista' })

    const nombreEquipo = `Equipo hijo ${randomUUID()}`
    const equipoId = await crearEquipoDePrueba(nombreEquipo)
    await admin.from('equipo_deportistas').insert({ persona_id: hijo.id, equipo_id: equipoId })
    await crearCompeticionConClasificacion(equipoId, 'Liga familia', [
      { equipoNombre: nombreEquipo, equipoId, posicion: 2, puntos: 9 },
    ])

    const { data: familia } = await admin.from('familias').insert({}).select('id').single()
    limpieza.familia(familia!.id)
    await admin.from('familia_tutores').insert({ familia_id: familia!.id, persona_id: tutor!.persona_id, es_contacto_principal: true })
    await admin.from('familiares_deportista').insert({ familia_id: familia!.id, persona_deportista_id: hijo.id })

    const elemento = await comoPersonaDePrueba(tutorUsuarioId, () => PaginaFamilia())

    expect(contieneTexto(elemento, 'Liga familia')).toBe(true)
  })

  // Feature #580: el tutor confirma la asistencia de sus hijos desde
  // /familia con las tarjetas y modales de Deportista, que reciben el
  // personas.id del hijo como `deportistaId`.
  it('un hijo con equipo muestra su semana y sus próximos partidos, respondiendo por él', async () => {
    const tutorUsuarioId = await crearPerfilDePrueba(`tutor-${randomUUID()}@test.local`, { rol: 'tutor' })
    usuariosCreados.push(tutorUsuarioId)
    const { data: tutor } = await admin.from('usuarios').select('persona_id').eq('id', tutorUsuarioId).single()

    const { data: hijo, error } = await admin
      .from('personas')
      .insert({ primer_apellido: '', nombre_pila: `Hijo de prueba ${randomUUID()}`, fecha_nacimiento: '2016-05-01' })
      .select('id')
      .single()
    if (error || !hijo) throw new Error(`No se pudo crear la persona de prueba: ${error?.message}`)
    limpieza.persona(hijo.id)
    const equipoId = await crearEquipoDePrueba(`Equipo hijo ${randomUUID()}`)
    await admin.from('equipo_deportistas').insert({ persona_id: hijo.id, equipo_id: equipoId })

    const { data: familia } = await admin.from('familias').insert({}).select('id').single()
    limpieza.familia(familia!.id)
    await admin.from('familia_tutores').insert({ familia_id: familia!.id, persona_id: tutor!.persona_id, es_contacto_principal: true })
    await admin.from('familiares_deportista').insert({ familia_id: familia!.id, persona_deportista_id: hijo.id })

    const elemento = await comoPersonaDePrueba(tutorUsuarioId, () => PaginaFamilia())

    expect(contieneTexto(elemento, 'Su semana')).toBe(true)
    expect(contieneTexto(elemento, 'Próximos partidos')).toBe(true)
    expect(contieneTexto(elemento, hijo.id)).toBe(true)
  })
})

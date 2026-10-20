import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { admin, crearPerfilDePrueba, personaIdDe, USUARIOS_PRUEBA } from './seedUsuarios'
import { tablasComoRol } from './tablasPropietario'
import { registroDeLimpieza } from './limpiezaDatosPrueba'

// Techdebt #912: fija el comportamiento de PostgREST/supabase-js que los
// tests dan por hecho al sembrar y comprobar con `admin` — si el helper deja
// de reproducirlo, los tests que se apoyan en él dejarían de probar lo que
// creen probar sin fallar.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function equipoDePrueba(datos: Record<string, unknown> = {}): Promise<string> {
  const id = limpieza.equipo(randomUUID())
  const { error } = await admin.from('equipos').insert({ id, nombre: `Equipo de prueba ${id}`, ...datos })
  expect(error).toBeNull()
  return id
}

async function perfilDePrueba(): Promise<{ usuarioId: string; personaId: string }> {
  const usuarioId = limpieza.usuario(await crearPerfilDePrueba(`tablas-${randomUUID()}@test.local`))
  return { usuarioId, personaId: await personaIdDe(usuarioId) }
}

describe('tablasPropietario: lectura y escritura', () => {
  it('insert + select + single devuelve la fila con los valores en JSON, como PostgREST', async () => {
    const id = limpieza.equipo(randomUUID())
    const { data, error } = await admin
      .from('equipos')
      .insert({ id, nombre: 'Equipo JSON', categoria: 'cadete', genero: undefined })
      .select('id, nombre, categoria, genero, created_at')
      .single()

    expect(error).toBeNull()
    expect(data).toMatchObject({ id, nombre: 'Equipo JSON', categoria: 'cadete', genero: null })
    // timestamptz como texto ISO con zona (la clave `undefined` no pisa el DEFAULT).
    expect(data!.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?\+00:00$/)
  })

  it('insert sin select devuelve data null; con varias filas, la clave que falta va a null', async () => {
    const a = limpieza.equipo(randomUUID())
    const b = limpieza.equipo(randomUUID())
    const insercion = await admin.from('equipos').insert([
      { id: a, nombre: 'A', categoria: 'cadete' },
      { id: b, nombre: 'B' },
    ])
    expect(insercion).toMatchObject({ data: null, error: null, count: null })

    const { data } = await admin.from('equipos').select('id, categoria').in('id', [a, b]).order('nombre', { ascending: false })
    expect(data).toEqual([
      { id: b, categoria: null },
      { id: a, categoria: 'cadete' },
    ])
  })

  it('un error de Postgres llega como error (con su código), sin lanzar', async () => {
    const { personaId } = await perfilDePrueba()
    const { data, error } = await admin.from('usuarios').insert({ persona_id: personaId, email: USUARIOS_PRUEBA.admin.email })

    expect(data).toBeNull()
    expect(error).toMatchObject({ code: '23505' })
    expect(error!.message).toMatch(/duplicate key|duplicada/)
  })

  it('single con 0 o varias filas devuelve PGRST116; maybeSingle con 0 devuelve null', async () => {
    const a = await equipoDePrueba({ categoria: 'alevin' })
    const b = await equipoDePrueba({ categoria: 'alevin' })

    const ninguna = await admin.from('equipos').select('id').eq('id', randomUUID()).single()
    expect(ninguna.data).toBeNull()
    expect(ninguna.error).toMatchObject({ code: 'PGRST116' })

    const varias = await admin.from('equipos').select('id').in('id', [a, b]).single()
    expect(varias.error).toMatchObject({ code: 'PGRST116' })

    const opcional = await admin.from('equipos').select('id').eq('id', randomUUID()).maybeSingle()
    expect(opcional).toMatchObject({ data: null, error: null, count: null })

    const variasOpcional = await admin.from('equipos').select('id').in('id', [a, b]).maybeSingle()
    expect(variasOpcional.error).toMatchObject({ code: 'PGRST116' })
  })

  it('una escritura con single que afecta a varias filas no se aplica', async () => {
    const a = await equipoDePrueba()
    const b = await equipoDePrueba()

    const { error } = await admin.from('equipos').update({ categoria: 'senior' }).in('id', [a, b]).select('id').single()
    expect(error).toMatchObject({ code: 'PGRST116' })

    const { data } = await admin.from('equipos').select('categoria').in('id', [a, b])
    expect(data).toEqual([{ categoria: null }, { categoria: null }])
  })

  it('update, delete, is, like y count con head', async () => {
    const id = await equipoDePrueba()

    const actualizado = await admin.from('equipos').update({ nombre: `Renombrado ${id}` }).eq('id', id).select('nombre').single()
    expect(actualizado.data).toEqual({ nombre: `Renombrado ${id}` })
    expect((await admin.from('equipos').select('id').eq('id', id).is('categoria', null)).data).toEqual([{ id }])
    expect((await admin.from('equipos').select('id').like('nombre', `Renombrado ${id}%`)).data).toEqual([{ id }])
    expect((await admin.from('equipos').select('id').ilike('nombre', `renombrado ${id}%`)).data).toEqual([{ id }])

    const contados = await admin.from('equipos').select('id', { count: 'exact', head: true }).eq('id', id)
    expect(contados).toMatchObject({ data: null, error: null, count: 1 })

    expect((await admin.from('equipos').delete().eq('id', id)).error).toBeNull()
    expect((await admin.from('equipos').select('id', { count: 'exact', head: true }).eq('id', id)).count).toBe(0)
  })
})

describe('tablasPropietario: relaciones embebidas', () => {
  it('a uno (la FK está en la tabla de origen) llega como objeto; a muchos, como array', async () => {
    const { usuarioId, personaId } = await perfilDePrueba()

    const { data: usuario } = await admin.from('usuarios').select('id, personas(id, persona_roles(rol))').eq('id', usuarioId).single()
    expect(usuario).toEqual({ id: usuarioId, personas: { id: personaId, persona_roles: [{ rol: 'entrenador' }] } })

    const { data: persona } = await admin.from('personas').select('persona_roles(rol), usuarios(id)').eq('id', personaId).single()
    expect(persona).toEqual({ persona_roles: [{ rol: 'entrenador' }], usuarios: [{ id: usuarioId }] })
  })

  it('!inner con un filtro sobre la relación descarta las filas sin coincidencia', async () => {
    const { personaId } = await perfilDePrueba()
    const consulta = (rol: string) =>
      admin.from('personas').select('id, persona_roles!inner(rol)').eq('id', personaId).eq('persona_roles.rol', rol)

    expect((await consulta('entrenador')).data).toEqual([{ id: personaId, persona_roles: [{ rol: 'entrenador' }] }])
    expect((await consulta('admin')).data).toEqual([])
  })
})

describe('tablasPropietario: rpc y roles de PostgREST', () => {
  it('rpc de una función escalar devuelve el valor; de una setof, la lista', async () => {
    const { data: temporada, error } = await admin.rpc('temporada_activa_id')
    expect(error).toBeNull()
    expect(temporada).toMatch(/^[0-9a-f-]{36}$/)

    const { usuarioId } = await perfilDePrueba()
    const { data: nombres } = await admin.rpc('nombres_usuarios', { p_ids: [usuarioId] })
    expect(nombres).toEqual([expect.objectContaining({ id: usuarioId })])
  })

  it('como anon o authenticated, sin privilegios sobre la tabla, error y sin datos', async () => {
    const id = await equipoDePrueba()
    for (const rol of ['anon', 'authenticated'] as const) {
      const { data, error } = await tablasComoRol(rol).from('equipos').select('id').eq('id', id)
      expect(data).toBeNull()
      expect(error).toMatchObject({ code: '42501' })
    }
  })
})

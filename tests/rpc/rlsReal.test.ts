import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { conTransaccion, conTransaccionSistema } from '@/lib/db/conTransaccion'
import { crearPerfilDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Feature #583 (RLS real): la app conecta con `app_voleibol` y las políticas
// se aplican de verdad. Regresión por rol (admin, secretaría, entrenador,
// deportista, tutor) y por club sobre las tablas de datos personales.
//
// Ojo: `club_unico_id()` es `select id from clubes limit 1`, sin orden. Con
// el segundo club de este fichero vivo, cualquier DEFAULT podría caer en él:
// todo lo que se siembra aquí lleva `club_id` explícito, y los usuarios del
// club A se crean antes que el club B.

const limpieza = registroDeLimpieza()

type Rol = 'admin' | 'secretaria' | 'entrenador' | 'deportista' | 'tutor'

let clubA: string
let clubB: string
const usuarios = {} as Record<Rol, string>
let personaDeportista: string
let otraPersonaA: string
let familiaA: string
let personaB: string
let usuarioAdminB: string
let familiaB: string

class Deshacer extends Error {
  constructor(public resultado: unknown) {
    super('deshacer')
  }
}

/** Ejecuta `fn` como `usuarioId` y deshace la transacción al terminar. */
async function comoUsuarioSinConfirmar<T>(usuarioId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  try {
    await conTransaccion(async (client) => {
      throw new Deshacer(await fn(client))
    }, usuarioId)
  } catch (error) {
    if (error instanceof Deshacer) return error.resultado as T
    throw error
  }
  throw new Error('inalcanzable')
}

async function idsVisibles(usuarioId: string, tabla: string, columna: string, ids: string[]): Promise<string[]> {
  return comoUsuarioSinConfirmar(usuarioId, async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `select ${columna} as id from ${tabla} where ${columna} = any($1::uuid[])`,
      [ids]
    )
    return rows.map((r) => r.id).sort()
  })
}

beforeAll(async () => {
  for (const rol of ['admin', 'secretaria', 'entrenador', 'deportista', 'tutor'] as Rol[]) {
    usuarios[rol] = limpieza.usuario(
      await crearPerfilDePrueba(`rls-${rol}-${randomUUID()}@test.local`, { rol, nombre: `RLS ${rol} ${randomUUID()}` })
    )
  }
  personaDeportista = await personaIdDe(usuarios.deportista)
  const personaTutor = await personaIdDe(usuarios.tutor)

  await conTransaccionPropietario(async (client) => {
    clubA = (await client.query<{ id: string }>('select club_id as id from personas where id = $1', [personaDeportista]))
      .rows[0].id

    otraPersonaA = limpieza.persona(
      (
        await client.query<{ id: string }>(`insert into personas (nombre_pila, primer_apellido, club_id) values ($1, '', $2) returning id`, [
          `RLS otra persona ${randomUUID()}`,
          clubA,
        ])
      ).rows[0].id
    )
    await client.query('insert into datos_federativos_persona (persona_id, dni) values ($1, $2), ($3, $4)', [
      personaDeportista,
      '11111111H',
      otraPersonaA,
      '22222222J',
    ])
    familiaA = (
      await client.query<{ id: string }>('insert into familias (club_id) values ($1) returning id', [clubA])
    ).rows[0].id
    await client.query('insert into familia_tutores (familia_id, persona_id) values ($1, $2)', [familiaA, personaTutor])
    await client.query('insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2)', [
      familiaA,
      otraPersonaA,
    ])

    // Club B, con su propia persona (y DNI), su admin y su familia.
    clubB = (
      await client.query<{ id: string }>(
        'insert into clubes (nombre, nombre_corto) values ($1, $1) returning id', [
        `Club RLS ${randomUUID()}`,
      ])
    ).rows[0].id
    personaB = (
      await client.query<{ id: string }>(`insert into personas (nombre_pila, primer_apellido, club_id) values ($1, '', $2) returning id`, [
        `RLS persona club B ${randomUUID()}`,
        clubB,
      ])
    ).rows[0].id
    await client.query('insert into datos_federativos_persona (persona_id, dni) values ($1, $2)', [personaB, '33333333P'])
    const personaAdminB = (
      await client.query<{ id: string }>(`insert into personas (nombre_pila, primer_apellido, club_id) values ($1, '', $2) returning id`, [
        `RLS admin club B ${randomUUID()}`,
        clubB,
      ])
    ).rows[0].id
    usuarioAdminB = (
      await client.query<{ id: string }>('insert into usuarios (persona_id, email) values ($1, $2) returning id', [
        personaAdminB,
        `rls-admin-b-${randomUUID()}@test.local`,
      ])
    ).rows[0].id
    await client.query("insert into persona_roles (persona_id, rol, club_id) values ($1, 'admin', $2)", [
      personaAdminB,
      clubB,
    ])
    familiaB = (
      await client.query<{ id: string }>('insert into familias (club_id) values ($1) returning id', [clubB])
    ).rows[0].id
  })
})

afterAll(async () => {
  await conTransaccionPropietario(async (client) => {
    await client.query('delete from familias where id = any($1::uuid[])', [[familiaA, familiaB]])
    await client.query(
      'delete from usuarios where persona_id in (select id from personas where club_id = $1)',
      [clubB]
    )
    const { rows: personasB } = await client.query<{ id: string }>('select id from personas where club_id = $1', [clubB])
    await client.query('delete from personas where club_id = $1', [clubB])
    // Feature #637: el DNI de la persona B cae en cascada y su fila de
    // auditoría no lleva el club_id del club B — se borra por persona.
    await client.query('delete from auditoria_datos_personales where persona_id = any($1::uuid[])', [personasB.map((p) => p.id)])
    await client.query('delete from clubes where id = $1', [clubB])
    // Feature #584: filas de auditoría que dejan las altas y bajas del club B.
    await client.query('delete from auditoria_datos_personales where club_id = $1', [clubB])
    // Feature #637: y las de las dos familias (la A es del club propio).
    await client.query("delete from auditoria_datos_personales where tabla = 'familias' and registro_id = any($1::uuid[])", [[familiaA, familiaB]])
  })
  await limpieza.limpiar()
})

describe('RLS real: catálogo', () => {
  it('la app conecta con app_voleibol, no como dueño', async () => {
    const rol = await conTransaccionSistema(async (client) => (await client.query('select current_user as rol')).rows[0].rol)
    expect(rol).toBe('app_voleibol')
  })

  it('toda tabla con RLS de public tiene al menos una política para app_voleibol (si no, la app no la vería)', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ tabla: string }>(
        `select c.relname as tabla
           from pg_class c
           join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
            and c.relname <> 'pgmigrations'
            -- Feature #585: la copia bloqueada es invisible para la app a propósito.
            and c.relname <> 'datos_bloqueados_persona'
            and not exists (
              select 1 from pg_policies p
               where p.schemaname = 'public' and p.tablename = c.relname
                 and 'app_voleibol' = any(p.roles)
            )`
      )
    )
    expect(rows.map((r) => r.tabla)).toEqual([])
  })

  // Techdebt #656: sin `TO`, una política se aplica a PUBLIC (anon y
  // authenticated incluidos).
  it('toda política de public tiene destinatario', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ politica: string }>(
        `select tablename || ': ' || policyname as politica from pg_policies
          where schemaname = 'public' and 'public' = any(roles)`
      )
    )
    expect(rows.map((r) => r.politica)).toEqual([])
  })

  // Techdebt #656: defensa en profundidad si se reactiva la Data API
  // (PostgREST). Las funciones sin ACL propia tienen EXECUTE para PUBLIC.
  it('ninguna tabla, secuencia ni función de public tiene privilegios para anon/authenticated/PUBLIC', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ objeto: string }>(
        `with acl as (
           select c.relname as objeto, (aclexplode(c.relacl)).grantee as grantee
             from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'S')
           union all
           select c.relname || '.' || a.attname, (aclexplode(a.attacl)).grantee
             from pg_attribute a
             join pg_class c on c.oid = a.attrelid
             join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and a.attacl is not null
           union all
           select p.proname || '()', (aclexplode(coalesce(p.proacl, acldefault('f', p.proowner)))).grantee
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
         )
         select distinct objeto || ' → ' || case when grantee = 0 then 'PUBLIC' else grantee::regrole::text end as objeto
           from acl
          where grantee = 0 or grantee::regrole::text in ('anon', 'authenticated')
          order by 1`
      )
    )
    expect(rows.map((r) => r.objeto)).toEqual([])
  })

  it('las tablas, secuencias y funciones nuevas no nacen con privilegios para anon/authenticated', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ tipo: string }>(
        `select distinct d.defaclobjtype::text || ' → ' || (aclexplode(d.defaclacl)).grantee::regrole::text as tipo
           from pg_default_acl d
           join pg_namespace n on n.oid = d.defaclnamespace
          where n.nspname = 'public' and d.defaclrole = 'postgres'::regrole`
      )
    )
    expect(rows.map((r) => r.tipo).filter((t) => / → (anon|authenticated)$/.test(t))).toEqual([])
  })

  // Techdebt #892: ninguna tabla se queda con la política permisiva de la
  // feature #583, ni con otra que lo deje todo abierto con otro nombre.
  it('ninguna política de app_voleibol lo permite todo', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ politica: string }>(
        `select tablename || ': ' || policyname as politica from pg_policies
          where schemaname = 'public' and 'app_voleibol' = any(roles)
            and (policyname = 'Acceso de la aplicación (RLS real pendiente)' or qual = 'true' or with_check = 'true')
          order by 1`
      )
    )
    expect(rows.map((r) => r.politica)).toEqual([])
  })

  // Techdebt #892: `(select f())` hace que Postgres evalúe la función una vez
  // por consulta y no en cada fila (docs/DATABASE.md §"Row Level Security").
  it('toda función de una política de app_voleibol va envuelta en (select …)', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ politica: string; expresion: string }>(
        `select tablename || ': ' || policyname as politica, coalesce(qual, '') || ' ' || coalesce(with_check, '') as expresion
           from pg_policies
          where schemaname = 'public' and 'app_voleibol' = any(roles)`
      )
    )
    const sinEnvolver = rows.filter((r) => /\b(?!EXISTS\b)[A-Za-z_][\w.]*\(/.test(sinLlamadasEnvueltas(r.expresion))).map((r) => r.politica)
    expect(sinEnvolver).toEqual([])
  })
})

/** `expresion` sin sus `( SELECT f(…) AS f)` (paréntesis equilibrados, admite llamadas anidadas en los argumentos). */
function sinLlamadasEnvueltas(expresion: string): string {
  let resto = expresion
  for (;;) {
    const inicio = resto.search(/\(\s*SELECT\s+[A-Za-z_][\w.]*\(/)
    if (inicio < 0) return resto
    let profundidad = 0
    let fin = inicio
    for (; fin < resto.length; fin++) {
      if (resto[fin] === '(') profundidad++
      else if (resto[fin] === ')' && --profundidad === 0) break
    }
    resto = resto.slice(0, inicio) + resto.slice(fin + 1)
  }
}

describe('RLS real: aislamiento por club', () => {
  it.each(['admin', 'secretaria', 'entrenador', 'deportista', 'tutor'] as Rol[])(
    '%s ve las personas de su club y nunca las de otro',
    async (rol) => {
      const visibles = await idsVisibles(usuarios[rol], 'personas', 'id', [otraPersonaA, personaB])
      expect(visibles).toEqual([otraPersonaA])
    }
  )

  it('el admin de otro club no ve personas, usuarios, roles ni familias del club A', async () => {
    expect(await idsVisibles(usuarioAdminB, 'personas', 'id', [otraPersonaA, personaB])).toEqual([personaB])
    expect(await idsVisibles(usuarioAdminB, 'usuarios', 'id', [usuarios.admin])).toEqual([])
    expect(await idsVisibles(usuarioAdminB, 'persona_roles', 'persona_id', [personaDeportista])).toEqual([])
    expect(await idsVisibles(usuarioAdminB, 'familias', 'id', [familiaA, familiaB])).toEqual([familiaB])
    expect(await idsVisibles(usuarioAdminB, 'familia_tutores', 'familia_id', [familiaA])).toEqual([])
    expect(await idsVisibles(usuarioAdminB, 'familiares_deportista', 'familia_id', [familiaA])).toEqual([])
  })

  it('el admin de un club no puede modificar personas de otro', async () => {
    const filas = await comoUsuarioSinConfirmar(usuarios.admin, async (client) =>
      (await client.query('update personas set nombre_pila = nombre_pila where id = $1', [personaB])).rowCount
    )
    expect(filas).toBe(0)
  })

  it('un usuario inexistente (sin club) no ve ninguna persona', async () => {
    expect(await idsVisibles(randomUUID(), 'personas', 'id', [otraPersonaA, personaB])).toEqual([])
  })

  it('el camino de sistema ve los datos de todos los clubes', async () => {
    const visibles = await conTransaccionSistema(async (client) => {
      const { rows } = await client.query<{ id: string }>('select id from personas where id = any($1::uuid[])', [
        [otraPersonaA, personaB],
      ])
      return rows.map((r) => r.id).sort()
    })
    expect(visibles).toEqual([otraPersonaA, personaB].sort())
  })
})

describe('RLS real: permisos por rol', () => {
  it.each([
    ['admin', 1],
    ['secretaria', 1],
    ['entrenador', 0],
    ['deportista', 0],
    ['tutor', 0],
  ] as [Rol, number][])('%s modifica personas de su club: %i fila(s)', async (rol, esperadas) => {
    const filas = await comoUsuarioSinConfirmar(usuarios[rol], async (client) =>
      (await client.query('update personas set nombre_pila = nombre_pila where id = $1', [otraPersonaA])).rowCount
    )
    expect(filas).toBe(esperadas)
  })

  it('un entrenador no puede crear personas', async () => {
    await expect(
      comoUsuarioSinConfirmar(usuarios.entrenador, (client) =>
        client.query(`insert into personas (nombre_pila, primer_apellido, club_id) values ($1, '', $2)`, [`RLS intrusa ${randomUUID()}`, clubA])
      )
    ).rejects.toThrow(/row-level security/)
  })

  it('secretaría no puede dar el rol admin, el admin sí', async () => {
    const insertarAdmin = (client: PoolClient) =>
      client.query("insert into persona_roles (persona_id, rol, club_id) values ($1, 'admin', $2)", [otraPersonaA, clubA])

    await expect(comoUsuarioSinConfirmar(usuarios.secretaria, insertarAdmin)).rejects.toThrow(/row-level security/)
    await expect(comoUsuarioSinConfirmar(usuarios.admin, insertarAdmin)).resolves.toBeTruthy()
  })

  it('secretaría tampoco puede dar el rol de director técnico (feature #603), el admin sí', async () => {
    const insertarDirector = (client: PoolClient) =>
      client.query("insert into persona_roles (persona_id, rol, club_id) values ($1, 'director_tecnico', $2)", [otraPersonaA, clubA])

    await expect(comoUsuarioSinConfirmar(usuarios.secretaria, insertarDirector)).rejects.toThrow(/row-level security/)
    await expect(comoUsuarioSinConfirmar(usuarios.admin, insertarDirector)).resolves.toBeTruthy()
  })

  it('secretaría tampoco puede dar el rol de responsable de material (feature #604), el admin sí', async () => {
    const insertarMaterial = (client: PoolClient) =>
      client.query("insert into persona_roles (persona_id, rol, club_id) values ($1, 'responsable_material', $2)", [otraPersonaA, clubA])

    await expect(comoUsuarioSinConfirmar(usuarios.secretaria, insertarMaterial)).rejects.toThrow(/row-level security/)
    await expect(comoUsuarioSinConfirmar(usuarios.admin, insertarMaterial)).resolves.toBeTruthy()
  })

  it('el DNI solo lo ven la propia persona y admin/secretaría de su club', async () => {
    const dnis = [personaDeportista, otraPersonaA, personaB]
    const col = 'persona_id'
    expect(await idsVisibles(usuarios.admin, 'datos_federativos_persona', col, dnis)).toEqual(
      [personaDeportista, otraPersonaA].sort()
    )
    expect(await idsVisibles(usuarios.secretaria, 'datos_federativos_persona', col, dnis)).toEqual(
      [personaDeportista, otraPersonaA].sort()
    )
    expect(await idsVisibles(usuarios.deportista, 'datos_federativos_persona', col, dnis)).toEqual([personaDeportista])
    expect(await idsVisibles(usuarios.entrenador, 'datos_federativos_persona', col, dnis)).toEqual([])
    expect(await idsVisibles(usuarios.tutor, 'datos_federativos_persona', col, dnis)).toEqual([])
    expect(await idsVisibles(usuarioAdminB, 'datos_federativos_persona', col, dnis)).toEqual([personaB])
  })

  // Techdebt #1041: una cuenta ya no actualiza su propia fila (lo hacen el
  // sistema o quien gestiona personas); el detalle, en rlsRealDatosPersonales.
  it('solo quien gestiona personas actualiza una fila de usuarios', async () => {
    const actualizar = (id: string) => (client: PoolClient) =>
      client.query('update usuarios set ultimo_login_en = ultimo_login_en where id = $1', [id]).then((r) => r.rowCount)

    expect(await comoUsuarioSinConfirmar(usuarios.entrenador, actualizar(usuarios.entrenador))).toBe(0)
    expect(await comoUsuarioSinConfirmar(usuarios.entrenador, actualizar(usuarios.deportista))).toBe(0)
    expect(await comoUsuarioSinConfirmar(usuarios.admin, actualizar(usuarios.deportista))).toBe(1)
  })

  it('cada usuario registra solo sus propios acuses y solo ve los suyos', async () => {
    const textoLegalId = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ id: string }>(
        "select id from textos_legales where club_id = $1 and tipo = 'privacidad' order by version desc limit 1",
        [clubA]
      )
      return rows[0]?.id
    })
    expect(textoLegalId, 'el club de pruebas debe tener una política de privacidad sembrada (#577)').toBeTruthy()

    const registrar = (usuarioId: string) => (client: PoolClient) =>
      client.query('insert into aceptaciones_textos_legales (usuario_id, texto_legal_id, club_id) values ($1, $2, $3)', [
        usuarioId,
        textoLegalId,
        clubA,
      ])

    await expect(comoUsuarioSinConfirmar(usuarios.entrenador, registrar(usuarios.deportista))).rejects.toThrow(
      /row-level security/
    )

    // Los usuarios de USUARIOS_PRUEBA ya tienen su acuse sembrado
    // (crearUsuariosDePrueba): un entrenador no debe ver ninguno ajeno.
    const vistos = await comoUsuarioSinConfirmar(usuarios.entrenador, async (client) => {
      await registrar(usuarios.entrenador)(client)
      const { rows } = await client.query<{ usuario_id: string }>(
        'select distinct usuario_id from aceptaciones_textos_legales'
      )
      return rows.map((r) => r.usuario_id)
    })
    expect(vistos).toEqual([usuarios.entrenador])

    const vistosPorAdmin = await comoUsuarioSinConfirmar(usuarios.admin, async (client) => {
      const { rows } = await client.query<{ total: number }>(
        'select count(distinct usuario_id)::int as total from aceptaciones_textos_legales'
      )
      return rows[0].total
    })
    expect(vistosPorAdmin).toBeGreaterThan(0)
  })
})

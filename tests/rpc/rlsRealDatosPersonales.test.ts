import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { crearPerfilDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { comoUsuarioSinConfirmar, crearClubAjenoConAdmin } from '../setup/rlsDePrueba'

// Techdebt #1041 (auditoría #1033): RLS de mínimo privilegio para los datos
// personales. Una cuenta sin permiso de gestión no lee el contacto de las
// personas ni las familias ajenas, nadie salvo el sistema lee las
// credenciales y una cuenta no cambia su propio `activo`, `email` ni
// `debe_cambiar_contrasena`.

const limpieza = registroDeLimpieza()

// Columnas que `app_voleibol` no puede leer: se leen por `personas_completas`
// y `usuarios_completos`. Una columna nueva nace sin `SELECT`: añadirla aquí
// (si es de contacto) o concederla en la migración (si no lo es).
const COLUMNAS_OCULTAS = {
  personas: ['direccion', 'email', 'fecha_nacimiento', 'fecha_nacimiento_solo_anio', 'mayor_de_14_sin_fecha', 'telefono'],
  usuarios: ['email'],
}

const TELEFONO_TUTOR = '600000001'
const TELEFONO_DEPORTISTA = '600000002'
const TELEFONO_OTRA = '600000003'

let admin: string
let secretaria: string
let entrenador: string // principal del equipo
let otroEntrenador: string
let deportista: string // alta activa en el equipo, hijo de la familia
let tutor: string
let otra: string // deportista del club sin relación con las demás
let adminAjeno: string
let borrarClubAjeno: () => Promise<void>

let personaDeportista: string
let personaTutor: string
let personaOtra: string
let familiaId: string
let equipoId: string

class Deshacer extends Error {
  constructor(public resultado: unknown) {
    super('deshacer')
  }
}

/** Ejecuta `fn` como camino de sistema y deshace la transacción al terminar. */
async function comoSistemaSinConfirmar<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  try {
    await conTransaccionSistema(async (client) => {
      throw new Deshacer(await fn(client))
    })
  } catch (error) {
    if (error instanceof Deshacer) return error.resultado as T
    throw error
  }
  throw new Error('inalcanzable')
}

async function idsVisibles(usuarioId: string, tabla: string, columna: string, ids: string[]): Promise<string[]> {
  return comoUsuarioSinConfirmar(usuarioId, async (client) => {
    const { rows } = await client.query<{ id: string }>(`select ${columna}::text as id from ${tabla} where ${columna} = any($1::uuid[])`, [ids])
    return rows.map((r) => r.id).sort()
  })
}

beforeAll(async () => {
  admin = limpieza.usuario(await crearPerfilDePrueba(`rls-1041-admin-${randomUUID()}@test.local`, { rol: 'admin' }))
  secretaria = limpieza.usuario(await crearPerfilDePrueba(`rls-1041-secretaria-${randomUUID()}@test.local`, { rol: 'secretaria' }))
  entrenador = limpieza.usuario(await crearPerfilDePrueba(`rls-1041-entrenador-${randomUUID()}@test.local`, { rol: 'entrenador' }))
  otroEntrenador = limpieza.usuario(await crearPerfilDePrueba(`rls-1041-otro-${randomUUID()}@test.local`, { rol: 'entrenador' }))
  deportista = limpieza.usuario(await crearPerfilDePrueba(`rls-1041-deportista-${randomUUID()}@test.local`, { rol: 'deportista' }))
  tutor = limpieza.usuario(await crearPerfilDePrueba(`rls-1041-tutor-${randomUUID()}@test.local`, { rol: 'tutor' }))
  otra = limpieza.usuario(await crearPerfilDePrueba(`rls-1041-otra-${randomUUID()}@test.local`, { rol: 'deportista' }))
  personaDeportista = await personaIdDe(deportista)
  personaTutor = await personaIdDe(tutor)
  personaOtra = await personaIdDe(otra)

  await conTransaccionPropietario(async (client) => {
    const clubId = (await client.query<{ club_id: string }>('select club_id from personas where id = $1', [personaDeportista])).rows[0].club_id
    const contacto = `update personas set telefono = $2, email = $3, direccion = 'C/ Falsa 1', fecha_nacimiento = $4 where id = $1`
    await client.query(contacto, [personaDeportista, TELEFONO_DEPORTISTA, `contacto-d-${randomUUID()}@test.local`, '2010-05-05'])
    await client.query(contacto, [personaTutor, TELEFONO_TUTOR, `contacto-t-${randomUUID()}@test.local`, '1980-01-01'])
    await client.query(contacto, [personaOtra, TELEFONO_OTRA, `contacto-o-${randomUUID()}@test.local`, '2011-06-06'])

    equipoId = limpieza.equipo(
      (
        await client.query<{ id: string }>('insert into equipos (nombre, entrenador_principal_id, club_id) values ($1, $2, $3) returning id', [
          `Equipo RLS 1041 ${randomUUID()}`,
          entrenador,
          clubId,
        ])
      ).rows[0].id
    )
    await client.query('insert into equipo_deportistas (persona_id, equipo_id) values ($1, $2)', [personaDeportista, equipoId])
    familiaId = limpieza.familia(
      (await client.query<{ id: string }>('insert into familias (club_id) values ($1) returning id', [clubId])).rows[0].id
    )
    await client.query('insert into familia_tutores (familia_id, persona_id) values ($1, $2)', [familiaId, personaTutor])
    await client.query('insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2)', [familiaId, personaDeportista])
  })

  // Después de los usuarios del club propio: `club_unico_id()` no tiene orden.
  const ajeno = await crearClubAjenoConAdmin()
  adminAjeno = ajeno.adminId
  borrarClubAjeno = ajeno.borrar
})

afterAll(async () => {
  await borrarClubAjeno()
  await limpieza.limpiar()
})

describe('columnas de contacto', () => {
  it.each(Object.entries(COLUMNAS_OCULTAS))('%s: app_voleibol no tiene SELECT en %j y sí en el resto', async (tabla, ocultas) => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ columna: string; legible: boolean }>(
        `select a.attname as columna, has_column_privilege('app_voleibol', c.oid, a.attnum, 'SELECT') as legible
           from pg_attribute a join pg_class c on c.oid = a.attrelid
          where c.relnamespace = 'public'::regnamespace and c.relname = $1 and a.attnum > 0 and not a.attisdropped
          order by a.attname`,
        [tabla]
      )
    )
    expect(rows.filter((r) => !r.legible).map((r) => r.columna)).toEqual([...ocultas].sort())
    expect(rows.filter((r) => r.legible).length).toBeGreaterThan(0)
  })

  it('usuarios ya no guarda password_hash ni google_id', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ columna: string }>(
        `select column_name as columna from information_schema.columns
          where table_schema = 'public' and table_name = 'usuarios' and column_name in ('password_hash', 'google_id')`
      )
    )
    expect(rows).toEqual([])
  })

  it.each([
    ['admin', () => admin],
    ['entrenador', () => entrenador],
    ['deportista', () => deportista],
  ])('%s no lee el contacto directamente de personas ni usuarios', async (_rol, quien) => {
    for (const consulta of ['select telefono from personas', 'select email from personas', 'select fecha_nacimiento from personas', 'select email from usuarios']) {
      await expect(comoUsuarioSinConfirmar(quien(), (client) => client.query(consulta))).rejects.toThrow(/permission denied/)
    }
  })

  it('el nombre sigue visible para todo el club', async () => {
    const nombres = await comoUsuarioSinConfirmar(entrenador, async (client) =>
      (await client.query('select nombre from personas where id = any($1::uuid[])', [[personaDeportista, personaOtra]])).rowCount
    )
    expect(nombres).toBe(2)
  })

  it('las vistas son de solo lectura para la app', async () => {
    for (const consulta of [
      `update personas_completas set telefono = 'x' where id = $1`,
      `delete from personas_completas where id = $1`,
      `update usuarios_completos set activo = false where persona_id = $1`,
      `delete from usuarios_completos where persona_id = $1`,
    ]) {
      await expect(comoUsuarioSinConfirmar(admin, (client) => client.query(consulta, [personaDeportista]))).rejects.toThrow(/permission denied/)
    }
  })
})

describe('personas_completas: quién ve el contacto', () => {
  it.each([
    ['admin', () => admin, () => [personaDeportista, personaTutor, personaOtra]],
    ['secretaria', () => secretaria, () => [personaDeportista, personaTutor, personaOtra]],
    ['deportista (solo la suya)', () => deportista, () => [personaDeportista]],
    ['tutor (la suya y la de su hijo)', () => tutor, () => [personaDeportista, personaTutor]],
    ['entrenador (ninguna)', () => entrenador, () => []],
    ['otra deportista (solo la suya)', () => otra, () => [personaOtra]],
    ['admin de otro club (ninguna)', () => adminAjeno, () => []],
  ])('%s', async (_nombre, quien, esperadas) => {
    const visibles = await idsVisibles(quien(), 'personas_completas', 'id', [personaDeportista, personaTutor, personaOtra])
    expect(visibles).toEqual([...esperadas()].sort())
  })

  it('una deportista no lee el teléfono de otra, ni un tutor el de otra familia', async () => {
    const telefonos = (usuarioId: string, personaId: string) =>
      comoUsuarioSinConfirmar(usuarioId, async (client) =>
        (await client.query<{ telefono: string }>('select telefono from personas_completas where id = $1', [personaId])).rows.map((r) => r.telefono)
      )
    expect(await telefonos(otra, personaDeportista)).toEqual([])
    expect(await telefonos(tutor, personaOtra)).toEqual([])
    expect(await telefonos(tutor, personaDeportista)).toEqual([TELEFONO_DEPORTISTA])
    expect(await telefonos(secretaria, personaOtra)).toEqual([TELEFONO_OTRA])
  })

  it('el camino de sistema lee el contacto de todas', async () => {
    const visibles = await comoSistemaSinConfirmar(async (client) =>
      (await client.query<{ id: string }>('select id from personas_completas where id = any($1::uuid[])', [[personaDeportista, personaTutor, personaOtra]])).rowCount
    )
    expect(visibles).toBe(3)
  })
})

describe('usuarios_completos y el email de acceso', () => {
  it.each([
    ['admin', () => admin, () => [admin, entrenador, deportista]],
    ['secretaria', () => secretaria, () => [admin, entrenador, deportista]],
    ['entrenador (solo el suyo)', () => entrenador, () => [entrenador]],
    ['deportista (solo el suyo)', () => deportista, () => [deportista]],
    ['admin de otro club (ninguno)', () => adminAjeno, () => []],
  ])('%s', async (_nombre, quien, esperados) => {
    const visibles = await idsVisibles(quien(), 'usuarios_completos', 'id', [admin, entrenador, deportista])
    expect(visibles).toEqual([...esperados()].sort())
  })

  it('el nombre de los usuarios del club sigue visible en usuarios', async () => {
    expect(await idsVisibles(deportista, 'usuarios', 'id', [admin, entrenador])).toEqual([admin, entrenador].sort())
  })
})

describe('una cuenta no cambia su propia fila de usuarios', () => {
  it.each([
    ['entrenador', () => entrenador],
    ['deportista', () => deportista],
    ['tutor', () => tutor],
  ])('%s no cambia su activo, su email ni su debe_cambiar_contrasena', async (_rol, quien) => {
    for (const cambio of ['activo = false', `email = 'otro@test.local'`, 'debe_cambiar_contrasena = true']) {
      const filas = await comoUsuarioSinConfirmar(quien(), async (client) =>
        (await client.query(`update usuarios set ${cambio} where id = $1`, [quien()])).rowCount
      )
      expect(filas, cambio).toBe(0)
    }
  })

  it('quien gestiona personas sí cambia la cuenta de otra persona; otro club, no', async () => {
    const desactivar = (client: PoolClient) =>
      client.query('update usuarios set activo = false where id = $1', [entrenador]).then((r) => r.rowCount)
    expect(await comoUsuarioSinConfirmar(secretaria, desactivar)).toBe(1)
    expect(await comoUsuarioSinConfirmar(admin, desactivar)).toBe(1)
    expect(await comoUsuarioSinConfirmar(adminAjeno, desactivar)).toBe(0)
  })
})

describe('credenciales', () => {
  const fijar = (destino: string) => async (client: PoolClient) =>
    (await client.query<{ fijada: boolean }>('select fijar_contrasena_usuario($1, $2, null) as fijada', [destino, 'hash-de-prueba'])).rows[0].fijada

  // Se borra con la cuenta (`ON DELETE CASCADE`).
  beforeAll(async () => {
    await conTransaccionPropietario((client) =>
      client.query(`insert into credenciales_usuario (usuario_id, password_hash, google_id) values ($1, 'hash-propio', $2)`, [entrenador, `google-${randomUUID()}`])
    )
  })

  it('quien no gestiona personas no fija la contraseña de nadie, ni la suya', async () => {
    for (const quien of [entrenador, deportista, tutor]) {
      for (const destino of [quien, admin]) {
        await expect(comoUsuarioSinConfirmar(quien, fijar(destino))).rejects.toMatchObject({ code: '42501' })
      }
    }
  })

  it('secretaría fija la de una cuenta del club, no la de dirección; el admin, la de cualquiera', async () => {
    expect(await comoUsuarioSinConfirmar(secretaria, fijar(entrenador))).toBe(true)
    await expect(comoUsuarioSinConfirmar(secretaria, fijar(admin))).rejects.toMatchObject({ code: '42501' })
    await expect(comoUsuarioSinConfirmar(secretaria, fijar(secretaria))).rejects.toMatchObject({ code: '42501' })
    expect(await comoUsuarioSinConfirmar(admin, fijar(entrenador))).toBe(true)
    expect(await comoUsuarioSinConfirmar(admin, fijar(secretaria))).toBe(true)
  })

  it('un admin de otro club no fija la contraseña de una cuenta de este', async () => {
    await expect(comoUsuarioSinConfirmar(adminAjeno, fijar(entrenador))).rejects.toMatchObject({ code: '42501' })
  })

  it('el camino de sistema la fija y la lee; fijarla además deja debe_cambiar_contrasena como se pide', async () => {
    const { hash, debe } = await comoSistemaSinConfirmar(async (client) => {
      await client.query('select fijar_contrasena_usuario($1, $2, true)', [entrenador, 'hash-sistema'])
      const { rows } = await client.query<{ password_hash: string; debe_cambiar_contrasena: boolean }>(
        `select c.password_hash, u.debe_cambiar_contrasena
           from credenciales_usuario c join usuarios u on u.id = c.usuario_id where c.usuario_id = $1`,
        [entrenador]
      )
      return { hash: rows[0].password_hash, debe: rows[0].debe_cambiar_contrasena }
    })
    expect(hash).toBe('hash-sistema')
    expect(debe).toBe(true)
  })

  it('una cuenta con sesión no lee ninguna credencial, ni la suya', async () => {
    for (const quien of [entrenador, admin]) {
      const filas = await comoUsuarioSinConfirmar(quien, async (client) => (await client.query('select * from credenciales_usuario')).rowCount)
      expect(filas).toBe(0)
    }
  })

  it('estado_credenciales_usuario: la propia cuenta y quien gestiona personas, sin ver la credencial', async () => {
    const estado = (quien: string, destino: string) =>
      comoUsuarioSinConfirmar(quien, async (client) =>
        (await client.query<{ tiene_contrasena: boolean; tiene_google: boolean }>('select tiene_contrasena, tiene_google from estado_credenciales_usuario($1)', [destino])).rows
      )
    expect(await estado(entrenador, entrenador)).toEqual([{ tiene_contrasena: true, tiene_google: true }])
    expect(await estado(admin, entrenador)).toEqual([{ tiene_contrasena: true, tiene_google: true }])
    expect(await estado(deportista, entrenador)).toEqual([])
    expect(await estado(adminAjeno, entrenador)).toEqual([])
  })
})

describe('familias', () => {
  it.each([
    ['tutor', () => tutor, true],
    ['hijo (deportista de la familia)', () => deportista, true],
    ['secretaria', () => secretaria, true],
    ['admin', () => admin, true],
    ['entrenador', () => entrenador, false],
    ['otra deportista', () => otra, false],
    ['admin de otro club', () => adminAjeno, false],
  ])('%s ve la familia, sus tutores y sus hijos: %s', async (_nombre, quien, ve) => {
    const esperado = ve ? [familiaId] : []
    expect(await idsVisibles(quien(), 'familias', 'id', [familiaId])).toEqual(esperado)
    expect(await idsVisibles(quien(), 'familia_tutores', 'familia_id', [familiaId])).toEqual(ve ? [familiaId] : [])
    expect(await idsVisibles(quien(), 'familiares_deportista', 'familia_id', [familiaId])).toEqual(ve ? [familiaId] : [])
  })

  it('el camino de sistema ve todas las familias', async () => {
    const filas = await comoSistemaSinConfirmar(async (client) => (await client.query('select id from familias where id = $1', [familiaId])).rowCount)
    expect(filas).toBe(1)
  })
})

describe('contacto_deportistas_equipo (feature #605)', () => {
  const contacto = (quien: string) =>
    comoUsuarioSinConfirmar(quien, async (client) =>
      (
        await client.query<{ persona_id: string; fecha_nacimiento: string; telefonos: string[] }>(
          `select persona_id, to_char(fecha_nacimiento, 'YYYY-MM-DD') as fecha_nacimiento, telefonos from contacto_deportistas_equipo($1)`,
          [equipoId]
        )
      ).rows
    )

  it('el entrenador del equipo recibe la fecha de nacimiento de sus deportistas y el teléfono de sus tutores, nada más', async () => {
    expect(await contacto(entrenador)).toEqual([{ persona_id: personaDeportista, fecha_nacimiento: '2010-05-05', telefonos: [TELEFONO_TUTOR] }])
  })

  it.each([
    ['otro entrenador', () => otroEntrenador],
    ['deportista', () => deportista],
    ['tutor', () => tutor],
    ['admin', () => admin],
    ['secretaria', () => secretaria],
    ['admin de otro club', () => adminAjeno],
  ])('%s no recibe nada', async (_nombre, quien) => {
    expect(await contacto(quien())).toEqual([])
  })
})

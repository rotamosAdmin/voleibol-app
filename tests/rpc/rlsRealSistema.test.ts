import { randomUUID } from 'node:crypto'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { comoUsuarioSinConfirmar, crearClubAjenoConAdmin } from '../setup/rlsDePrueba'

// Techdebt #892 (fase 1): las tablas de credenciales y seguridad solo las
// toca el camino de sistema. Un usuario con sesión, aunque sea admin, no
// lee ni escribe sesiones, tokens ni intentos de acceso; la fecha de la
// última invitación de las fichas la da fecha_ultima_invitacion().

const limpieza = registroDeLimpieza()

// Columna por la que se localiza la fila sembrada y alta que un usuario no
// puede hacer. `$1` es una marca única; `$2`, el usuario que la intenta.
const TABLAS: Record<string, { columna: string; alta: string }> = {
  sesiones_autenticacion: {
    columna: 'token_hash',
    alta: `insert into sesiones_autenticacion (token_hash, usuario_id, expira_en) values ($1, $2, now() + interval '1 day')`,
  },
  tokens_credencial: {
    columna: 'token_hash',
    alta: `insert into tokens_credencial (token_hash, usuario_id, tipo, expira_en) values ($1, $2, 'recuperacion', now() + interval '1 hour')`,
  },
  intentos_acceso: {
    columna: 'identificador_hash',
    alta: `insert into intentos_acceso (identificador_hash, tipo) select $1, 'fallo_login' where $2::uuid is not null`,
  },
  // Techdebt #1041: la contraseña y la cuenta de Google de cada usuario.
  credenciales_usuario: {
    columna: 'google_id',
    alta: `insert into credenciales_usuario (google_id, usuario_id) values ($1, $2)`,
  },
  historial_intentos_acceso_bloqueado: {
    columna: 'email',
    alta: `insert into historial_intentos_acceso_bloqueado (email, usuario_id, tipo) values ($1, $2, 'login')`,
  },
}
const NOMBRES_TABLAS = Object.keys(TABLAS)

const marca = `rls-892-${randomUUID()}`
let admin: string
let secretaria: string
let entrenador: string
let adminB: string
let borrarClubAjeno: () => Promise<void>

async function fechaInvitacionVistaPor(usuarioId: string): Promise<string | null> {
  return comoUsuarioSinConfirmar(usuarioId, async (client) => {
    const { rows } = await client.query<{ fecha: string | null }>('select fecha_ultima_invitacion($1) as fecha', [entrenador])
    return rows[0].fecha
  })
}

beforeAll(async () => {
  admin = limpieza.usuario(await crearPerfilDePrueba(`rls-892-admin-${randomUUID()}@test.local`, { rol: 'admin' }))
  secretaria = limpieza.usuario(await crearPerfilDePrueba(`rls-892-secretaria-${randomUUID()}@test.local`, { rol: 'secretaria' }))
  entrenador = limpieza.usuario(await crearPerfilDePrueba(`rls-892-entrenador-${randomUUID()}@test.local`, { rol: 'entrenador' }))

  await conTransaccionPropietario(async (client) => {
    // Una fila de cada tabla, del entrenador (sesiones y tokens caen en
    // cascada con su usuario; las otras dos se borran en afterAll).
    await client.query(`insert into sesiones_autenticacion (token_hash, usuario_id, expira_en) values ($1, $2, now() + interval '1 day')`, [
      marca,
      entrenador,
    ])
    await client.query(
      `insert into tokens_credencial (token_hash, usuario_id, tipo, expira_en) values ($1, $2, 'invitacion', now() + interval '7 days')`,
      [marca, entrenador]
    )
    await client.query(`insert into credenciales_usuario (usuario_id, google_id) values ($1, $2)`, [entrenador, marca])
    await client.query(`insert into intentos_acceso (identificador_hash, tipo) values ($1, 'fallo_login')`, [marca])
    await client.query(`insert into historial_intentos_acceso_bloqueado (email, usuario_id, tipo) values ($1, $2, 'login')`, [
      marca,
      entrenador,
    ])
  })

  const ajeno = await crearClubAjenoConAdmin()
  adminB = ajeno.adminId
  borrarClubAjeno = ajeno.borrar
})

afterAll(async () => {
  await conTransaccionPropietario(async (client) => {
    await client.query('delete from intentos_acceso where identificador_hash like $1', [`${marca}%`])
    await client.query('delete from historial_intentos_acceso_bloqueado where email like $1', [`${marca}%`])
  })
  await borrarClubAjeno()
  await limpieza.limpiar()
})

describe('RLS real: tablas solo de sistema (catálogo)', () => {
  it('cada tabla tiene como única política de app_voleibol la del camino de sistema', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ tabla: string; politica: string; cmd: string; qual: string; with_check: string }>(
        `select tablename as tabla, policyname as politica, cmd, qual, with_check
           from pg_policies
          where schemaname = 'public' and tablename = any($1) and 'app_voleibol' = any(roles)
          order by tablename`,
        [NOMBRES_TABLAS]
      )
    )
    expect(rows.map((r) => [r.tabla, r.politica, r.cmd])).toEqual(
      [...NOMBRES_TABLAS].sort().map((tabla) => [tabla, 'Solo el camino de sistema', 'ALL'])
    )
    // Envuelta en `(select …)`: una evaluación por consulta, no por fila.
    for (const fila of rows) {
      expect(fila.qual).toMatch(/^\(\s*SELECT (public\.)?app_es_sistema\(\)/)
      expect(fila.with_check).toMatch(/^\(\s*SELECT (public\.)?app_es_sistema\(\)/)
    }
  })
})

describe.each(NOMBRES_TABLAS)('RLS real: %s solo para el camino de sistema', (tabla) => {
  const { columna, alta } = TABLAS[tabla]

  it('un admin con sesión no ve la fila; el camino de sistema sí', async () => {
    const consulta = `select count(*)::int as total from ${tabla} where ${columna} = $1`
    const comoAdmin = await comoUsuarioSinConfirmar(admin, (client) => client.query<{ total: number }>(consulta, [marca]))
    const comoSistema = await conTransaccionSistema((client) => client.query<{ total: number }>(consulta, [marca]))

    expect(comoAdmin.rows[0].total).toBe(0)
    expect(comoSistema.rows[0].total).toBe(1)
  })

  it('un admin con sesión no puede dar de alta, modificar ni borrar filas', async () => {
    await expect(comoUsuarioSinConfirmar(admin, (client) => client.query(alta, [`${marca}-alta`, admin]))).rejects.toThrow(
      /row-level security/
    )

    const cambios = await comoUsuarioSinConfirmar(admin, async (client) => ({
      modificadas: (await client.query(`update ${tabla} set ${columna} = ${columna} where ${columna} = $1`, [marca])).rowCount,
      borradas: (await client.query(`delete from ${tabla} where ${columna} = $1`, [marca])).rowCount,
    }))
    expect(cambios).toEqual({ modificadas: 0, borradas: 0 })
  })
})

describe('fecha_ultima_invitacion', () => {
  it('admin y secretaría del club ven la fecha de la última invitación', async () => {
    expect(await fechaInvitacionVistaPor(admin)).toEqual(expect.any(String))
    expect(await fechaInvitacionVistaPor(secretaria)).toEqual(expect.any(String))
  })

  it('quien no gestiona personas, o es de otro club, no la ve', async () => {
    expect(await fechaInvitacionVistaPor(entrenador)).toBeNull()
    expect(await fechaInvitacionVistaPor(adminB)).toBeNull()
  })
})

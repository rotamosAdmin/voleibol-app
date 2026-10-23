import { describe, it, expect, afterAll } from 'vitest'
import { Pool } from 'pg'
import { DATABASE_URL_PROPIETARIO } from '../setup/config'
import { PERMISOS_POR_ROL, tienePermiso } from '@/lib/auth/permisos'
import type { Rol } from '@/lib/auth/roles'

// Techdebt #895: la matriz de permisos está dos veces, en TypeScript
// (`PERMISOS_POR_ROL`, lib/auth/permisos.ts) y en las funciones SQL que usan
// el RLS y las funciones `SECURITY DEFINER`. Para cada rol (y para una cuenta
// sin roles) se crea un usuario de prueba y se comprueba que cada función SQL
// responde lo mismo que `tienePermiso()`. Cambiar un permiso en un lado sin el
// otro hace fallar este test.
//
// Los usuarios se crean en una transacción de dueño que acaba en ROLLBACK: no
// queda ninguna fila (ni de auditoría) que limpiar.

/** Función SQL sin argumentos → lo que dice la matriz de TypeScript para esos roles. */
const FUNCIONES_SQL: Record<string, (roles: Rol[]) => boolean> = {
  es_admin: (roles) => tienePermiso(roles, 'gestionarClub'),
  puede_gestionar_personas: (roles) => tienePermiso(roles, 'gestionarPersonas'),
  puede_gestionar_deportivo: (roles) => tienePermiso(roles, 'gestionarDeportivo'),
  puede_ver_estadisticas: (roles) => tienePermiso(roles, 'verEstadisticas'),
  puede_acceder_operaciones: (roles) => tienePermiso(roles, 'accederOperaciones'),
  // Personal del club: quien entra en Administración o es entrenador.
  es_personal_del_club: (roles) => tienePermiso(roles, 'accederAdmin') || tienePermiso(roles, 'accederEntrenador'),
}

const ROLES = Object.keys(PERMISOS_POR_ROL) as Rol[]
const CASOS: Rol[][] = [...ROLES.map((rol) => [rol]), []]

const pool = new Pool({ connectionString: DATABASE_URL_PROPIETARIO, max: 1 })
afterAll(() => pool.end())

/** Respuesta de cada función SQL para un usuario con `roles`, calculada en una transacción que se deshace. */
async function respuestasSql(): Promise<Map<string, Record<string, boolean>>> {
  const client = await pool.connect()
  const respuestas = new Map<string, Record<string, boolean>>()
  try {
    await client.query('BEGIN')
    for (const [indice, roles] of CASOS.entries()) {
      const {
        rows: [persona],
      } = await client.query<{ id: string }>(
        "insert into personas (nombre_pila, primer_apellido) values ('Matriz', $1) returning id",
        [`Permisos895 ${indice}`]
      )
      const {
        rows: [usuario],
      } = await client.query<{ id: string }>('insert into usuarios (persona_id, username) values ($1, $2) returning id', [
        persona.id,
        `matriz-permisos-895-${indice}`,
      ])
      for (const rol of roles) await client.query('insert into persona_roles (persona_id, rol) values ($1, $2)', [persona.id, rol])

      await client.query("select set_config('app.current_user_id', $1, true)", [usuario.id])
      const columnas = Object.keys(FUNCIONES_SQL).map((funcion) => `${funcion}() as ${funcion}`)
      const { rows } = await client.query<Record<string, boolean>>(`select ${columnas.join(', ')}`)
      respuestas.set(roles.join(',') || 'sin roles', rows[0])
    }
  } finally {
    await client.query('ROLLBACK')
    client.release()
  }
  return respuestas
}

describe('la matriz de permisos coincide en TypeScript y en SQL', () => {
  it('los roles de TypeScript son los que admite persona_roles', async () => {
    const { rows } = await pool.query<{ definicion: string }>(
      "select pg_get_constraintdef(oid) as definicion from pg_constraint where conname = 'persona_roles_rol_check'"
    )
    const rolesSql = [...rows[0].definicion.matchAll(/'([a-z_]+)'::text/g)].map((m) => m[1])
    expect([...rolesSql].sort()).toEqual([...ROLES].sort())
  })

  it('cada función SQL de permisos responde lo mismo que tienePermiso() para cada rol', async () => {
    const respuestas = await respuestasSql()
    for (const roles of CASOS) {
      const caso = roles.join(',') || 'sin roles'
      const esperado = Object.fromEntries(Object.entries(FUNCIONES_SQL).map(([funcion, segunTs]) => [funcion, segunTs(roles)]))
      expect(respuestas.get(caso), caso).toEqual(esperado)
    }
  })
})

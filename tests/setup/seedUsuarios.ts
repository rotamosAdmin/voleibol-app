import { createClient } from '@supabase/supabase-js'
import { SUPABASE_LOCAL_URL, SUPABASE_LOCAL_SERVICE_ROLE_KEY } from './config'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { hashContrasena } from '@/lib/auth/contrasena'

// Se conserva para Storage (subida de fotos de incidencias, issue #70) y
// otros usos de tests que todavía hablan con Supabase Auth/Storage
// directamente — la identidad de los usuarios de prueba ya no pasa por aquí
// (sub-issue 120.2).
export const admin = createClient(SUPABASE_LOCAL_URL, SUPABASE_LOCAL_SERVICE_ROLE_KEY)

export const USUARIOS_PRUEBA = {
  admin: { email: 'admin@test.local', password: 'Test1234!' },
  entrenadorPrincipal: { email: 'principal@test.local', password: 'Test1234!' },
  entrenadorSecundario: { email: 'secundario@test.local', password: 'Test1234!' },
  entrenadorAjeno: { email: 'ajeno@test.local', password: 'Test1234!' },
}

/**
 * Borra un perfil de prueba y su usuario de Supabase Auth asociado, si lo
 * tiene. Desde que la 120.2 quitó `perfiles_id_fkey` (issue #178), borrar
 * solo el usuario de Auth ya no arrastra el perfil en cascada — hay que
 * borrar ambos explícitamente para no dejar perfiles huérfanos en la base
 * local entre ejecuciones de test. `admin.auth.admin.deleteUser()` no falla
 * si `id` no existe en `auth.users` (caso normal desde la 120.5, issue #181:
 * casi ningún perfil de prueba pasa ya por Supabase Auth), así que sigue
 * siendo seguro llamarla siempre.
 */
export async function borrarUsuarioDePrueba(id: string): Promise<void> {
  await admin.from('perfiles').delete().eq('id', id)
  await admin.auth.admin.deleteUser(id)
}

/**
 * Inserta un perfil de prueba directamente en `perfiles`, sin pasar por
 * Supabase Auth — desde la 120.5 (issue #181) ya no existe el trigger
 * `al_crear_usuario` que antes autocreaba el perfil al invocar
 * `admin.auth.admin.createUser()`, así que este es el mecanismo compartido
 * para sembrar un perfil de prueba (mismo patrón que ya usaban
 * `crearUsuariosDePrueba()` de este fichero y `crearPerfilDePrueba()` de
 * `tests/lib/authActions.test.ts`). Limpiar con `borrarUsuarioDePrueba(id)`.
 */
export async function crearPerfilDePrueba(
  email: string,
  opciones: { nombre?: string; activo?: boolean; rol?: 'admin' | 'entrenador' } = {}
): Promise<string> {
  const { data, error } = await admin
    .from('perfiles')
    .insert({
      nombre: opciones.nombre ?? email,
      email,
      activo: opciones.activo ?? true,
      rol: opciones.rol ?? 'entrenador',
    })
    .select('id')
    .single()
  if (error || !data) throw new Error(`No se pudo crear el perfil de prueba: ${error?.message}`)
  return data.id as string
}

// Inserta los perfiles de prueba directamente (password_hash = hashContrasena(...))
// en vez de crearlos vía Supabase Auth (admin.auth.admin.createUser()) —
// mecanismo de identidad propia, issue #177/#178. Idempotente frente a una
// base local persistida entre ejecuciones (actualiza si el email ya existe,
// en vez de fallar), mismo criterio que el admin.auth.admin.createUser()
// original ("already been registered").
export async function crearUsuariosDePrueba() {
  await conTransaccion(async (client) => {
    for (const [clave, datos] of Object.entries(USUARIOS_PRUEBA)) {
      const rol = clave === 'admin' ? 'admin' : 'entrenador'
      const passwordHash = hashContrasena(datos.password)

      const { rows } = await client.query<{ id: string }>('select id from perfiles where email = $1', [datos.email])
      if (rows[0]) {
        await client.query('update perfiles set password_hash = $1, rol = $2, activo = true where id = $3', [
          passwordHash,
          rol,
          rows[0].id,
        ])
      } else {
        await client.query('insert into perfiles (nombre, email, password_hash, rol) values ($1, $2, $3, $4)', [
          datos.email,
          datos.email,
          passwordHash,
          rol,
        ])
      }
    }
  })
}
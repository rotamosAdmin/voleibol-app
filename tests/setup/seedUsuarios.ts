import { createClient } from '@supabase/supabase-js'
import { SUPABASE_LOCAL_URL, SUPABASE_LOCAL_SERVICE_ROLE_KEY } from './config'
import { hashContrasena, verificarContrasena } from '@/lib/auth/contrasena'
import type { PoolClient } from 'pg'
import { conTransaccionPropietario } from './conTransaccionPropietario'

// Se conserva para Storage (subida de fotos de incidencias, issue #70) y
// otros usos de tests que todavía hablan con Supabase Auth/Storage
// directamente — la identidad de los usuarios de prueba ya no pasa por aquí
// (sub-issue 120.2).
export const admin = createClient(SUPABASE_LOCAL_URL, SUPABASE_LOCAL_SERVICE_ROLE_KEY)

export const USUARIOS_PRUEBA = {
  admin: { email: 'admin@test.local', password: 'Test1234!' },
  // Feature #581: gestiona Admin › Personas y nada más (lib/auth/permisos.ts).
  secretaria: { email: 'secretaria@test.local', password: 'Test1234!' },
  // Feature #603: lo deportivo de Admin, sin Personas (lib/auth/permisos.ts).
  directorTecnico: { email: 'director-tecnico@test.local', password: 'Test1234!' },
  // Feature #604: balones, estadísticas e incidencias de material.
  responsableMaterial: { email: 'responsable-material@test.local', password: 'Test1234!' },
  entrenadorPrincipal: { email: 'principal@test.local', password: 'Test1234!' },
  entrenadorSecundario: { email: 'secundario@test.local', password: 'Test1234!' },
  entrenadorAjeno: { email: 'ajeno@test.local', password: 'Test1234!' },
}

/**
 * `usuarios.id` de un usuario de prueba de `USUARIOS_PRUEBA`. Feature #583
 * (RLS real): las funciones de lectura de lib/ corren en nombre de un
 * usuario, y las políticas solo dejan ver los datos personales de su club.
 */
export async function idDeUsuarioDePrueba(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { data, error } = await admin.from('usuarios').select('id').eq('email', USUARIOS_PRUEBA[usuario].email).single()
  if (error || !data) throw new Error(`No se pudo resolver el id de "${usuario}": ${error?.message}`)
  return data.id as string
}

/** `personas.id` de un usuario de prueba (feature #579: la asistencia cuelga de la persona). */
export async function personaIdDe(usuarioId: string): Promise<string> {
  const { data, error } = await admin.from('usuarios').select('persona_id').eq('id', usuarioId).single()
  if (error || !data) throw new Error(`No se encontró la persona del usuario ${usuarioId}: ${error?.message}`)
  return data.persona_id as string
}

/**
 * Borra un usuario de prueba (y su persona asociada) y el usuario de
 * Supabase Auth asociado, si lo tiene. Desde que la 120.2 quitó
 * `perfiles_id_fkey` (issue #178), borrar solo el usuario de Auth ya no
 * arrastra el perfil en cascada — hay que borrar ambos explícitamente para
 * no dejar filas huérfanas en la base local entre ejecuciones de test.
 * Desde la 120.5 (issue #181) casi ningún usuario de prueba pasa ya por
 * Supabase Auth: `admin.auth.admin.deleteUser()` se llama solo para los que
 * siguen en `auth.users` (techdebt #727, ver `borrarUsuariosDePrueba`).
 */
/**
 * Feature #584: los triggers de auditoría dejan filas en
 * `auditoria_datos_personales` por cada alta y borrado de prueba. Se borran
 * aparte, en su propia transacción (el borrado de la persona puede abortar la
 * suya), para no repetir la acumulación de basura de la techdebt #296.
 */
export async function borrarAuditoriaDePrueba(personaIds: string | string[]): Promise<void> {
  await conTransaccionPropietario((client) =>
    client.query('delete from auditoria_datos_personales where persona_id = any($1::uuid[])', [
      ([] as string[]).concat(personaIds),
    ])
  )
}

export async function borrarUsuarioDePrueba(id: string): Promise<void> {
  await borrarUsuariosDePrueba([id])
}

/**
 * Techdebt #727: borra en lote — una sola transacción con un `delete ...
 * any($1)` por tabla, en vez de una transacción (más una llamada HTTP a
 * GoTrue) por usuario. En serie, un fichero con ~70 usuarios de prueba
 * tardaba ~5 s solo en este paso, el último de `limpiar()`: en la suite
 * completa se pasaba del `hookTimeout` del `afterAll` y los usuarios que no
 * llegaban a borrarse quedaban huérfanos en la base local.
 *
 * Nunca borra a los usuarios base de `USUARIOS_PRUEBA` aunque se le pasen.
 * Si el lote choca con una FK (`historial_balones.cambiado_por` es la única
 * sin cascada hacia `usuarios`), repite uno a uno para que ese usuario no
 * impida borrar los demás, y relanza el primer error al terminar.
 */
export async function borrarUsuariosDePrueba(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  let personaIds: string[]
  try {
    personaIds = await conTransaccionPropietario((client) => borrarFilasDeUsuarios(client, ids))
  } catch (error) {
    if (ids.length === 1) throw error
    let primerError: unknown = null
    for (const id of ids) {
      await borrarUsuariosDePrueba([id]).catch((e) => {
        primerError ??= e
      })
    }
    if (primerError) throw primerError
    return
  }
  await borrarAuditoriaDePrueba(personaIds)
  // `admin.auth.admin.deleteUser()` solo hace falta para quien tenga cuenta
  // en Supabase Auth: desde la 120.5 (issue #181) casi ningún usuario de
  // prueba la tiene (ver tests/rpc/politicasLecturaAutenticados.test.ts).
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<{ id: string }>('select id from auth.users where id = any($1::uuid[])', [ids])
  )
  await Promise.all(rows.map((r) => admin.auth.admin.deleteUser(r.id)))
}

async function borrarFilasDeUsuarios(client: PoolClient, idsPedidos: string[]): Promise<string[]> {
  const { rows: filtrados } = await client.query<{ id: string }>(
    'select id from usuarios where id = any($1::uuid[]) and (email is null or email <> all($2::text[]))',
    [idsPedidos, Object.values(USUARIOS_PRUEBA).map((u) => u.email)]
  )
  const ids = filtrados.map((r) => r.id)
  if (ids.length === 0) return []
  // Feature #637: usuario_id es ON DELETE SET NULL — sin esto, los intentos
  // de acceso bloqueado del usuario de prueba sobreviven con su email.
  await client.query(
    `delete from historial_intentos_acceso_bloqueado
      where usuario_id = any($1::uuid[]) or email in (select email from usuarios where id = any($1::uuid[]))`,
    [ids]
  )
  // Feature #646: `operaciones.persona_id` es ON DELETE SET NULL — sin
  // esto, las solicitudes de restablecimiento (y las alertas de intentos
  // de acceso) sobre la persona de prueba sobreviven huérfanas.
  await client.query(
    'delete from operaciones where persona_id in (select persona_id from usuarios where id = any($1::uuid[]))',
    [ids]
  )
  const { rows } = await client.query<{ persona_id: string }>(
    'delete from usuarios where id = any($1::uuid[]) returning persona_id',
    [ids]
  )
  const personaIds = rows.map((r) => r.persona_id).filter(Boolean)
  // ON DELETE CASCADE se lleva por delante persona_roles. Si alguna otra
  // tabla de prueba dejó una persona referenciada (RESTRICT), se deja —
  // mismo criterio "best effort" que ya tenía esta limpieza. Con SAVEPOINT:
  // un error a pelo abortaría la transacción entera y el COMMIT final se
  // convertiría en un ROLLBACK silencioso, sin borrar tampoco los usuarios.
  await client.query('savepoint personas_de_prueba')
  try {
    await client.query('delete from personas where id = any($1::uuid[])', [personaIds])
  } catch {
    await client.query('rollback to savepoint personas_de_prueba')
    for (const personaId of personaIds) {
      await client.query('savepoint persona_de_prueba')
      await client
        .query('delete from personas where id = $1', [personaId])
        .catch(() => client.query('rollback to savepoint persona_de_prueba'))
    }
  }
  return personaIds
}

/**
 * Inserta una persona + un usuario (+ el rol pedido en `persona_roles`) de
 * prueba directamente en las tablas, sin pasar por Supabase Auth — desde la
 * 120.5 (issue #181) ya no existe el trigger `al_crear_usuario` que antes
 * autocreaba el perfil al invocar `admin.auth.admin.createUser()`, así que
 * este es el mecanismo compartido para sembrar un usuario de prueba (mismo
 * patrón que ya usaban `crearUsuariosDePrueba()` de este fichero y
 * `crearPerfilDePrueba()` de `tests/lib/authActions.test.ts`). Devuelve el
 * id del usuario (no el de la persona) — es el que usan sesiones/tokens.
 * Limpiar con `borrarUsuarioDePrueba(id)`.
 */
export async function crearPerfilDePrueba(
  email: string,
  opciones: { nombre?: string; activo?: boolean; rol?: 'admin' | 'secretaria' | 'director_tecnico' | 'responsable_material' | 'arbitro' | 'entrenador' | 'deportista' | 'tutor' } = {}
): Promise<string> {
  const nombre = opciones.nombre ?? email
  const activo = opciones.activo ?? true
  const rol = opciones.rol ?? 'entrenador'

  return conTransaccionPropietario(async (client) => {
    const { rows: personaRows } = await client.query<{ id: string }>(
      `insert into personas (nombre_pila, primer_apellido, club_id) values ($1, '', club_unico_id()) returning id`,
      [nombre]
    )
    const personaId = personaRows[0].id

    const { rows: usuarioRows } = await client.query<{ id: string }>(
      'insert into usuarios (persona_id, email, activo) values ($1, $2, $3) returning id',
      [personaId, email, activo]
    )

    await client.query('insert into persona_roles (persona_id, rol, club_id) values ($1, $2, club_unico_id())', [
      personaId,
      rol,
    ])

    return usuarioRows[0].id
  })
}

// Inserta los usuarios de prueba directamente (password_hash = hashContrasena(...))
// en vez de crearlos vía Supabase Auth (admin.auth.admin.createUser()) —
// mecanismo de identidad propia, issue #177/#178. Idempotente frente a una
// base local persistida entre ejecuciones (actualiza si el email ya existe,
// en vez de fallar), mismo criterio que el admin.auth.admin.createUser()
// original ("already been registered").
export async function crearUsuariosDePrueba() {
  await conTransaccionPropietario(async (client) => {
    for (const [clave, datos] of Object.entries(USUARIOS_PRUEBA)) {
      const rol =
        clave === 'admin' || clave === 'secretaria'
          ? clave
          : clave === 'directorTecnico'
            ? 'director_tecnico'
            : clave === 'responsableMaterial'
              ? 'responsable_material'
              : 'entrenador'
      const passwordHash = hashContrasena(datos.password)

      const { rows } = await client.query<{ id: string; persona_id: string; password_hash: string | null; activo: boolean }>(
        'select id, persona_id, password_hash, activo from usuarios where email = $1',
        [datos.email]
      )
      if (rows[0]) {
        // Solo si de verdad cambia algo (feature #637): el hash lleva sal
        // aleatoria, así que reescribirlo siempre era un UPDATE real en cada
        // fichero de test — y cada uno dejaba una fila por usuario base en
        // `auditoria_datos_personales` (trigger de la feature #584).
        const hashVigente = rows[0].password_hash !== null && verificarContrasena(datos.password, rows[0].password_hash)
        if (!hashVigente || !rows[0].activo) {
          await client.query('update usuarios set password_hash = $1, activo = true where id = $2', [
            hashVigente ? rows[0].password_hash : passwordHash,
            rows[0].id,
          ])
        }
        await client.query(
          `insert into persona_roles (persona_id, rol, club_id)
           values ($1, $2, club_unico_id())
           on conflict (persona_id, rol, club_id) do nothing`,
          [rows[0].persona_id, rol]
        )
      } else {
        const { rows: personaRows } = await client.query<{ id: string }>(
          `insert into personas (nombre_pila, primer_apellido, club_id) values ($1, '', club_unico_id()) returning id`,
          [datos.email]
        )
        await client.query('insert into usuarios (persona_id, email, password_hash) values ($1, $2, $3)', [
          personaRows[0].id,
          datos.email,
          passwordHash,
        ])
        await client.query('insert into persona_roles (persona_id, rol, club_id) values ($1, $2, club_unico_id())', [
          personaRows[0].id,
          rol,
        ])
      }

      // Acuse de la política vigente (feature #578): sin él, proxy.ts
      // redirige cualquier ruta protegida a /acuse-privacidad. Idempotente
      // (índice único), y no hace nada si el club no tiene política.
      await client.query(
        `insert into aceptaciones_textos_legales (usuario_id, texto_legal_id)
         select u.id, t.id
           from usuarios u
          cross join lateral (
            select id from textos_legales
             where club_id = club_unico_id() and tipo = 'privacidad' and vigente_desde <= now()
             order by vigente_desde desc, version desc
             limit 1
          ) t
          where u.email = $1
         on conflict do nothing`,
        [datos.email]
      )
    }
  })
}

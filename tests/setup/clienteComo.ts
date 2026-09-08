import { conTransaccion } from '@/lib/db/conTransaccion'
import { crearSesion } from '@/lib/auth/sesion'
import { USUARIOS_PRUEBA } from './seedUsuarios'

/**
 * Crea una sesión real (tabla sesiones_autenticacion, mecanismo de identidad
 * propia — issue #177/#178) para uno de los usuarios de prueba y devuelve el
 * token en claro. crearSesion() no depende de que cookies().set() tenga
 * efecto observable (el mock de tests/setup/mockNextHeaders.ts lo ignora),
 * así que se puede llamar fuera de almacenCookiePeticion.run() — mismo
 * criterio que tests/lib/sesion.test.ts.
 */
export async function clienteComo(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  const { email } = USUARIOS_PRUEBA[usuario]

  const perfilId = await conTransaccion(async (client) => {
    const { rows } = await client.query<{ id: string }>('select id from perfiles where email = $1', [email])
    return rows[0]?.id ?? null
  })
  if (!perfilId) {
    throw new Error(`No se encontró el perfil de prueba "${usuario}" (${email})`)
  }

  return crearSesion(perfilId)
}

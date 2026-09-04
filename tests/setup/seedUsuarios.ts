import { createClient } from '@supabase/supabase-js'
import { SUPABASE_LOCAL_URL, SUPABASE_LOCAL_SERVICE_ROLE_KEY } from './config'

export const admin = createClient(SUPABASE_LOCAL_URL, SUPABASE_LOCAL_SERVICE_ROLE_KEY)

export const USUARIOS_PRUEBA = {
  admin: { email: 'admin@test.local', password: 'Test1234!' },
  entrenadorPrincipal: { email: 'principal@test.local', password: 'Test1234!' },
  entrenadorSecundario: { email: 'secundario@test.local', password: 'Test1234!' },
  entrenadorAjeno: { email: 'ajeno@test.local', password: 'Test1234!' },
}

export async function crearUsuariosDePrueba() {
  for (const [clave, datos] of Object.entries(USUARIOS_PRUEBA)) {
    const { data, error } = await admin.auth.admin.createUser({
      email: datos.email,
      password: datos.password,
      email_confirm: true, // no hace falta confirmar el email en local
    })
    if (error && !error.message.includes('already been registered')) {
      throw error
    }
    // El trigger `al_crear_usuario` ya inserta la fila en `perfiles`
    // automáticamente con rol 'entrenador' por defecto.
    // Al admin de prueba hay que subirle el rol a mano:
    if (clave === 'admin' && data?.user) {
      await admin.from('perfiles').update({ rol: 'admin' }).eq('id', data.user.id)
    }
  }
}
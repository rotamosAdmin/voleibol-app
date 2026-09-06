'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { origenActual } from '@/lib/origenPeticion'
import {
  comprobarAccesoBloqueadoPorEmail,
  comprobarBloqueoTrasLogin,
  perfilEstaBloqueado,
} from '@/lib/auth/accesoBloqueado'

const ERROR_CREDENCIALES = 'Email o contraseña incorrectos.'
const ERROR_ENLACE_CADUCADO =
  'No se ha podido actualizar la contraseña. El enlace puede haber caducado — solicita uno nuevo desde "¿Has olvidado tu contraseña?".'

export type ResultadoAuth = { ok: true } | { ok: false; error: string }

/** Usada por BotonCerrarSesion.tsx y BotonCerrarSesionAdmin.tsx (código idéntico antes de la #118). */
export async function cerrarSesion(): Promise<void> {
  const supabase = await crearClienteSupabaseServidor()
  await supabase.auth.signOut()
}

export async function iniciarSesion(email: string, contrasena: string): Promise<ResultadoAuth> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.auth.signInWithPassword({ email, password: contrasena })
  if (error) {
    return { ok: false, error: ERROR_CREDENCIALES }
  }

  // Un perfil desactivado no debe poder entrar aunque la contraseña sea
  // correcta, con el mismo mensaje que unas credenciales incorrectas
  // (issue #8).
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const bloqueado = user ? await comprobarBloqueoTrasLogin(supabase, user.id) : false

  if (bloqueado) {
    await supabase.auth.signOut()
    return { ok: false, error: ERROR_CREDENCIALES }
  }

  return { ok: true }
}

export async function solicitarRecuperacion(email: string): Promise<void> {
  const trimmed = email.trim()
  if (!trimmed) return

  // Un perfil desactivado no debe recibir el correo, pero la pantalla debe
  // mostrar el mismo mensaje de éxito genérico para cualquier email (issue
  // #8). Si la comprobación falla por cualquier motivo, se trata como "no
  // bloqueado" y se sigue con el envío normal — restablecer-contraseña
  // vuelve a comprobar `activo` antes de permitir fijar la contraseña, así
  // que no depende solo de este paso.
  let bloqueado = false
  try {
    bloqueado = await comprobarAccesoBloqueadoPorEmail(trimmed)
  } catch {
    bloqueado = false
  }

  if (!bloqueado) {
    const supabase = await crearClienteSupabaseServidor()
    await supabase.auth.resetPasswordForEmail(trimmed, {
      redirectTo: `${await origenActual()}/restablecer-contrasena`,
    })
  }
}

export async function restablecerContrasena(nuevaContrasena: string): Promise<ResultadoAuth> {
  const supabase = await crearClienteSupabaseServidor()

  const {
    data: { user },
  } = await supabase.auth.getUser()
  const bloqueado = user ? await perfilEstaBloqueado(supabase, user.id) : false

  if (bloqueado) {
    await supabase.auth.signOut()
    return { ok: false, error: ERROR_ENLACE_CADUCADO }
  }

  const { error } = await supabase.auth.updateUser({ password: nuevaContrasena })
  if (error) {
    return { ok: false, error: ERROR_ENLACE_CADUCADO }
  }

  return { ok: true }
}

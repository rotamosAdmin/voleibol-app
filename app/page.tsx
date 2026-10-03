import { redirect } from 'next/navigation'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { rutaInicial } from '@/lib/auth/permisos'

// El orden de aterrizaje por rol vive en rutaInicial() (lib/auth/permisos.ts,
// feature #581) — es solo el de aterrizaje, no expulsa de los otros roles.
export default async function PaginaInicio() {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)
  redirect(rutaInicial(identidad))
}

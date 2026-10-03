import { redirect } from 'next/navigation'
import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { consultarAcusePendiente } from '@/lib/acuseTextosLegales'
import { consultarTextoLegalVigente, extraerPrimeraCapa } from '@/lib/textosLegales'
import FormularioAcusePrivacidad from './FormularioAcusePrivacidad'

/**
 * Acuse obligatorio de la información de privacidad (feature #578, épica
 * #572) — proxy.ts bloquea el resto de la app mientras quede algo pendiente,
 * igual que /cambiar-contrasena-inicial (issue #502), y con su mismo patrón
 * `AuthLayout`. Muestra la primera capa de la versión vigente
 * (extraerPrimeraCapa(), la misma que lleva el email de invitación) y enlaza
 * la política completa. Es un acuse ("he leído"), no un consentimiento.
 * Sin nada pendiente (ya acusado, o club sin política), vuelve a `/`.
 */
export default async function PaginaAcusePrivacidad() {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const [club, datos] = await Promise.all([
    obtenerClubActual(),
    conTransaccion(async (client) => {
      const pendiente = await consultarAcusePendiente(client, usuarioId)
      const texto = pendiente ? await consultarTextoLegalVigente(client, 'privacidad') : null
      return pendiente && texto ? { pendiente, texto } : null
    }, usuarioId),
  ])
  if (!datos) redirect('/')

  const { pendiente, texto } = datos
  const filas = extraerPrimeraCapa(texto.contenido)

  return (
    <AuthLayout
      nombreClub={club.nombre}
      titulo="Protección de datos"
      subtitulo={
        pendiente.propio
          ? 'Antes de continuar, lee la información básica sobre cómo trata el club tus datos.'
          : 'El club ha actualizado la información sobre protección de datos. Léela antes de continuar.'
      }
    >
      <FormularioAcusePrivacidad textoLegalId={texto.id} filas={filas} hijos={pendiente.hijos} />
    </AuthLayout>
  )
}

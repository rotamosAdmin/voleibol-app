'use client'

import FormField from '@/components/ui/FormField'

/**
 * Email de la cuenta de una persona nueva. Sustituye al selector de método
 * de acceso de la issue #502 (feature #144): toda cuenta lleva un nombre de
 * usuario nominal que calcula la app, así que solo queda decidir si hay
 * email (invitación) o no (contraseña temporal, feature #647). Reutilizado
 * por los formularios de alta y por `ModalCrearCuentaDeportista`.
 */
export default function CampoEmailCuenta({
  idPrefix,
  email,
  onCambiarEmail,
}: {
  idPrefix: string
  email: string
  onCambiarEmail: (email: string) => void
}) {
  return (
    <FormField
      label="Email"
      htmlFor={`${idPrefix}-email`}
      helper={
        email.trim()
          ? 'Recibirá un email para crear su contraseña. Su nombre de usuario lo genera la app (nombre.apellidos) y lo verás al guardar.'
          : 'Opcional. Sin email, se creará con una contraseña temporal que verás una sola vez al guardar, junto con su nombre de usuario (nombre.apellidos, lo genera la app). Deberá cambiarla en su primer inicio de sesión — comunícasela por otro medio.'
      }
    >
      <input
        id={`${idPrefix}-email`}
        type="email"
        value={email}
        onChange={(e) => onCambiarEmail(e.target.value)}
        placeholder="ana.ruiz@email.com"
        className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
      />
    </FormField>
  )
}

/** Texto de éxito tras crear una cuenta, con el usuario asignado. */
export function mensajeCuentaCreada(username: string, conEmail: boolean): string {
  return conEmail
    ? `Invitación enviada. Recibirá un email para crear su contraseña. Su usuario es ${username}.`
    : `Cuenta creada con el usuario ${username}. Hazle llegar esta contraseña temporal por otro medio: tendrá que cambiarla en su primer inicio de sesión.`
}

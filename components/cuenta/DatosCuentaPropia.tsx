'use client'

import { Lock, Mail } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import LogoGoogle from '@/components/ui/LogoGoogle'
import CamposNombreApellidos from '@/app/admin/personas/CamposNombreApellidos'
import type { CuentaPropia, PersonaCuenta } from '@/lib/cuentaPropia'
import type { EstadoCuentaPropia } from './useCuentaPropia'

const CLASE_INPUT = 'h-11 w-full rounded-lg border px-3 text-sm font-body focus:border-club foco-campo'

type DatosCuentaPropiaProps = {
  cuenta: CuentaPropia
  estado: EstadoCuentaPropia
  /** Prefijo de los `id` de los campos ("administrador", "cuenta"). */
  idPrefix: string
}

/**
 * Datos editables de la cuenta propia (nombre y apellidos, correo con
 * cambio aprobado y confirmado, feature #1084) y, al lado, sus métodos de acceso reales, solo
 * informativos — mockup `docs/mockups/adjustments/Administrador_Desktop.png`.
 * Compartido por Ajustes › Administrador (feature #675) y "Mi cuenta"
 * (feature #723).
 */
export default function DatosCuentaPropia({ cuenta, estado, idPrefix }: DatosCuentaPropiaProps) {
  const { nombre, setNombre, email, setEmail, emailPendiente, errorEmail } = estado
  return (
    <div className="grid gap-6 md:grid-cols-2 md:gap-0">
      {/* Datos editables */}
      <div className="flex flex-col gap-5 md:pr-6">
        <div className="flex flex-col gap-2">
          <CamposNombreApellidos idPrefix={idPrefix} valor={nombre} onCambiar={setNombre} />
          {cuenta.tieneContrasena && cuenta.username && (
            <p className="text-sm font-body text-text-secondary">
              Tu usuario de acceso es <span className="font-medium text-ink">{cuenta.username}</span>; se recalcula si cambias el nombre o
              los apellidos.
            </p>
          )}
        </div>

        <FormField
          label="Correo electrónico"
          htmlFor={`${idPrefix}-email`}
          error={errorEmail ?? undefined}
          helper="Si lo cambias, tendrás que aprobarlo desde tu correo actual y confirmarlo desde el nuevo: no cambiará hasta entonces."
        >
          <input
            id={`${idPrefix}-email`}
            type="email"
            autoComplete="email"
            value={email}
            aria-invalid={!!errorEmail}
            onChange={(e) => setEmail(e.target.value)}
            className={`${CLASE_INPUT} ${errorEmail ? 'border-danger' : 'border-line'}`}
          />
        </FormField>
        {emailPendiente && (
          <p className="flex items-start gap-2 text-sm font-body text-text-secondary">
            <Mail size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-club" aria-hidden="true" />
            {emailPendiente.paso === 'aprobacion' ? (
              <span>
                Cambio a <span className="font-medium text-ink">{emailPendiente.email}</span> pendiente de aprobar: abre el enlace
                que te hemos enviado a tu correo actual.
              </span>
            ) : (
              <span>
                Pendiente de confirmar: <span className="font-medium text-ink">{emailPendiente.email}</span>. Si esa dirección se
                puede usar, le habrá llegado un enlace de confirmación: ábrelo para terminar el cambio.
              </span>
            )}
          </p>
        )}
      </div>

      {/* Método de acceso (informativo) */}
      <div className="flex flex-col gap-4 border-t border-line pt-6 md:border-l md:border-t-0 md:pl-6 md:pt-0">
        <p className="text-sm font-medium font-body text-ink">Método de acceso</p>
        <ul aria-label="Métodos de acceso de tu cuenta" className="grid grid-cols-2 rounded-lg border border-line">
          <MetodoAcceso activo={cuenta.tieneGoogle} icono={<LogoGoogle size={16} />} etiqueta="Google" />
          <MetodoAcceso activo={cuenta.tieneContrasena} icono={<Lock size={16} aria-hidden="true" />} etiqueta="Contraseña" />
        </ul>
        <div className="flex items-start gap-3 rounded-lg border border-line bg-info/5 p-4">
          {cuenta.tieneGoogle ? (
            <LogoGoogle size={24} />
          ) : (
            <Lock size={24} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
          )}
          <p className="text-sm font-body text-text-secondary">{textoAcceso(cuenta)}</p>
        </div>
      </div>
    </div>
  )
}

function textoAcceso(persona: PersonaCuenta): string {
  const usuario = persona.username ? ` (usuario ${persona.username})` : ''
  if (persona.tieneGoogle && persona.tieneContrasena) {
    return `Accedes con tu cuenta de Google o con tu usuario${usuario} y tu contraseña.`
  }
  if (persona.tieneGoogle) return 'Accedes con tu cuenta de Google. No es necesario configurar una contraseña.'
  if (persona.tieneContrasena) return `Accedes con tu usuario${usuario} y tu contraseña.`
  return 'Tu cuenta todavía no tiene ningún método de acceso activo.'
}

function MetodoAcceso({ activo, icono, etiqueta }: { activo: boolean; icono: React.ReactNode; etiqueta: string }) {
  return (
    <li
      aria-label={`${etiqueta}: ${activo ? 'activo' : 'no activo'}`}
      className={`flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold font-body ${
        activo ? 'bg-club text-white' : 'text-text-secondary'
      }`}
    >
      {activo && etiqueta === 'Google' ? (
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-surface">{icono}</span>
      ) : (
        icono
      )}
      {etiqueta}
    </li>
  )
}

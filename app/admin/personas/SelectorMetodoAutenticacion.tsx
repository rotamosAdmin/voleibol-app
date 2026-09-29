'use client'

import { Mail, User, Users } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import SegmentTabs from '@/components/ui/SegmentTabs'
import { CONTRASENA_INICIAL_POR_DEFECTO, type MetodoAutenticacion } from '@/lib/auth/constantesAuth'

/**
 * Método de acceso al dar de alta una persona nueva (issue #502): email
 * (invitación por email, comportamiento previo a esta issue), usuario
 * (usuario/contraseña, sin email) o ambos. Reutilizado por los 4
 * formularios de alta (`FormularioEntrenador`, `FormularioDeportista`,
 * `FormularioFamilia`, `FormularioAnadirTutor`).
 */
export default function SelectorMetodoAutenticacion({
  idPrefix,
  metodo,
  onCambiarMetodo,
  email,
  onCambiarEmail,
  username,
  onCambiarUsername,
}: {
  idPrefix: string
  metodo: MetodoAutenticacion
  onCambiarMetodo: (metodo: MetodoAutenticacion) => void
  email: string
  onCambiarEmail: (email: string) => void
  username: string
  onCambiarUsername: (username: string) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium font-body text-ink">Método de acceso</p>
        <SegmentTabs
          activa={metodo}
          onCambiar={(id) => onCambiarMetodo(id as MetodoAutenticacion)}
          opciones={[
            { id: 'email', etiqueta: 'Email', icono: <Mail size={16} aria-hidden="true" /> },
            { id: 'usuario', etiqueta: 'Usuario', icono: <User size={16} aria-hidden="true" /> },
            { id: 'ambos', etiqueta: 'Ambos', icono: <Users size={16} aria-hidden="true" /> },
          ]}
        />
      </div>

      {(metodo === 'email' || metodo === 'ambos') && (
        <FormField label="Email" htmlFor={`${idPrefix}-email`}>
          <input
            id={`${idPrefix}-email`}
            type="email"
            value={email}
            onChange={(e) => onCambiarEmail(e.target.value)}
            placeholder="ana.ruiz@email.com"
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          />
        </FormField>
      )}

      {(metodo === 'usuario' || metodo === 'ambos') && (
        <FormField
          label="Nombre de usuario"
          htmlFor={`${idPrefix}-username`}
          helper={
            metodo === 'usuario'
              ? `Se creará con la contraseña inicial "${CONTRASENA_INICIAL_POR_DEFECTO}". Deberá cambiarla en su primer inicio de sesión — comunícasela por otro medio (no se envía ningún email).`
              : undefined
          }
        >
          <input
            id={`${idPrefix}-username`}
            value={username}
            onChange={(e) => onCambiarUsername(e.target.value)}
            placeholder="ana.ruiz"
            className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
          />
        </FormField>
      )}
    </div>
  )
}

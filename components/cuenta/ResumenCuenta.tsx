import { Check, KeyRound, Mail, Shield, User, X } from 'lucide-react'
import { inicialesDe } from '@/lib/inicialesPersona'
import type { PersonaCuenta } from '@/lib/cuentaPropia'

/** "Google y contraseña", "Google", "Contraseña" o "Sin acceso" — métodos reales de la cuenta. */
function textoMetodo(persona: PersonaCuenta): string {
  if (!persona.tieneCuenta) return 'Sin cuenta'
  if (persona.tieneGoogle && persona.tieneContrasena) return 'Google y contraseña'
  if (persona.tieneGoogle) return 'Google'
  if (persona.tieneContrasena) return 'Contraseña'
  return 'Pendiente de activar'
}

type ResumenCuentaProps = {
  persona: PersonaCuenta
  titulo: string
  /** La cuenta de la sesión (textos en segunda persona) o la de otra persona del equipo. */
  propia: boolean
  /** "Ver el mío" — solo Ajustes › Administrador, al mirar a otra persona. */
  onVolver?: () => void
  /**
   * Lista "No puede": solo para el administrador (Ajustes › Administrador y
   * su propio "Mi cuenta"). Al resto de roles solo les interesa lo que sí
   * pueden hacer (feature #723).
   */
  verNoPuede?: boolean
}

/**
 * Columna "Resumen" (mockup `public/Mocks/adjustments/Administrador_Desktop.png`):
 * avatar, nombre y roles, datos de la cuenta y sus privilegios ("puede / no
 * puede", de `PERMISOS_POR_ROL`). Ajustes › Administrador (feature #675) y
 * "Mi cuenta" (feature #723).
 */
export default function ResumenCuenta({ persona, titulo, propia, onVolver, verNoPuede = true }: ResumenCuentaProps) {
  const metodo = textoMetodo(persona)
  return (
    <section className="rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-display text-lg font-bold uppercase tracking-wide text-ink">{titulo}</h2>
        {onVolver && (
          <button type="button" onClick={onVolver} className="text-sm font-body font-medium text-club hover:underline">
            Ver el mío
          </button>
        )}
      </div>

      <div className="mt-5 flex items-center gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-line bg-marfil">
          <span className="font-display text-xl font-bold text-text-secondary">{inicialesDe(persona.nombrePila, persona.primerApellido)}</span>
        </div>
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold font-body text-ink">{persona.nombre}</p>
          <p className="text-sm font-body text-text-secondary">{persona.roles.join(' · ')}</p>
        </div>
      </div>

      <dl className="mt-5 divide-y divide-line">
        <DatoResumen Icono={User} etiqueta="Nombre" valor={persona.nombre} />
        <DatoResumen Icono={Mail} etiqueta="Correo electrónico" valor={persona.email ?? 'Sin correo'} />
        <DatoResumen Icono={KeyRound} etiqueta="Método de acceso" valor={metodo} />
      </dl>

      <div className="mt-4">
        <h3 className="text-sm font-semibold font-body text-ink">Privilegios</h3>
        {persona.privilegios.puede.length > 0 ? (
          <ul aria-label="Puede" className="mt-2 flex flex-col gap-1.5">
            {persona.privilegios.puede.map((texto) => (
              <li key={texto} className="flex items-start gap-2 text-sm font-body text-ink">
                <Check size={16} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                {texto}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm font-body text-text-secondary">
            {!persona.tieneCuenta
              ? 'Sin cuenta: no accede a la aplicación.'
              : propia
                ? 'Tu cuenta no gestiona nada del club: consultas tu propia información.'
                : 'Su rol todavía no tiene ningún permiso en la aplicación.'}
          </p>
        )}
        {verNoPuede && persona.privilegios.noPuede.length > 0 && (
          <ul aria-label="No puede" className="mt-3 flex flex-col gap-1.5">
            {persona.privilegios.noPuede.map((texto) => (
              <li key={texto} className="flex items-start gap-2 text-sm font-body text-text-secondary">
                <X size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                {texto}
              </li>
            ))}
          </ul>
        )}
      </div>

      {persona.tieneCuenta && (persona.tieneGoogle || persona.tieneContrasena) && (
        <div className="mt-5 flex items-start gap-3 rounded-lg bg-club/5 p-4">
          <Shield size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-club" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold font-body text-ink">{propia ? 'Tu cuenta está protegida' : 'Cuenta protegida'}</p>
            <p className="mt-2 text-sm font-body text-text-secondary">
              {persona.tieneGoogle
                ? `${propia ? 'Usas' : 'Usa'} autenticación con Google, un acceso seguro y sencillo.`
                : 'La contraseña se guarda cifrada: nadie del club puede verla.'}
            </p>
          </div>
        </div>
      )}
    </section>
  )
}

function DatoResumen({ Icono, etiqueta, valor }: { Icono: typeof User; etiqueta: string; valor: string }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <Icono size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-club" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="text-sm font-semibold font-body text-ink">{etiqueta}</dt>
        <dd className="mt-1 break-all text-sm font-body text-text-secondary">{valor}</dd>
      </div>
    </div>
  )
}

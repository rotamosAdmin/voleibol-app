import { Mail, MapPin, Phone } from 'lucide-react'

/**
 * Teléfono, email y dirección de una persona, uno por línea con su icono
 * (`DataCard` completa y `PersonHeader`, techdebt #908). El teléfono y el
 * email son enlaces `tel:`/`mailto:`; lo que no hay no se pinta.
 */
export default function ContactoPersona({
  telefono,
  email,
  direccion,
}: {
  telefono?: string | null
  email?: string | null
  direccion?: string | null
}) {
  return (
    <div className="mt-2 flex flex-col gap-1">
      {telefono && (
        <a href={`tel:${telefono}`} className="flex items-center gap-1.5 font-body text-sm text-text-secondary hover:text-ink">
          <Phone size={16} className="shrink-0" aria-hidden="true" />
          {telefono}
        </a>
      )}
      {email && (
        <a href={`mailto:${email}`} className="flex items-center gap-1.5 font-body text-sm text-text-secondary hover:text-ink">
          <Mail size={16} className="shrink-0" aria-hidden="true" />
          {email}
        </a>
      )}
      {direccion && (
        <span className="flex items-center gap-1.5 font-body text-sm text-text-secondary">
          <MapPin size={16} className="shrink-0" aria-hidden="true" />
          {direccion}
        </span>
      )}
    </div>
  )
}

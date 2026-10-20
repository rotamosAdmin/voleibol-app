import { Globe, Mail, MapPin, Phone, User, type LucideIcon } from 'lucide-react'
import { webVisible } from '@/lib/identidadClub'
import { enlaceContactoPatrocinador, type AccionContacto, type DatosPatrocinador } from '@/lib/patrocinadores'

type LineasContactoPatrocinadorProps = {
  patrocinador: Pick<
    DatosPatrocinador,
    'direccion' | 'personaContacto' | 'telefono' | 'email' | 'web' | 'accionContacto'
  >
  /**
   * La línea de la «Acción de contacto» configurada pasa a ser el enlace
   * (`mailto:`, `tel:` o la web en una pestaña nueva) — modal de la cabecera
   * (feature #814). Sin ella (Ajustes › Patrocinadores, #812), todo es texto.
   */
  conEnlace?: boolean
}

type Linea = { Icono: LucideIcon; texto: string; etiqueta: string; accion?: AccionContacto }

/**
 * Datos de contacto de un patrocinador, una línea con icono por dato
 * rellenado: dirección, persona de contacto, teléfono, email y web (siempre).
 * Orden de los mockups `docs/mockups/ads/Ajustes_Patrocinadores_Desktop.png`
 * y `Patrocinadores_Vista_Mobile.png`; la persona de contacto (que piden las
 * issues y los mockups no tienen), antes del teléfono. Extraído de
 * `PestanaPatrocinadores` (#812) y reutilizado tal cual en
 * `BotonPatrocinadores` (#814).
 */
export default function LineasContactoPatrocinador({ patrocinador, conEnlace = false }: LineasContactoPatrocinadorProps) {
  const { direccion, personaContacto, telefono, email, web, accionContacto } = patrocinador
  const lineas = [
    direccion && { Icono: MapPin, texto: direccion, etiqueta: 'Dirección' },
    personaContacto && { Icono: User, texto: personaContacto, etiqueta: 'Persona de contacto' },
    telefono && { Icono: Phone, texto: telefono, etiqueta: 'Teléfono', accion: 'telefono' },
    email && { Icono: Mail, texto: email, etiqueta: 'Email', accion: 'email' },
    { Icono: Globe, texto: webVisible(web), etiqueta: 'Web', accion: 'web' },
  ].filter(Boolean) as Linea[]
  const enlace = conEnlace ? enlaceContactoPatrocinador(patrocinador) : null

  return (
    <ul className="mt-2 flex flex-col gap-1">
      {lineas.map(({ Icono, texto, etiqueta, accion }) => {
        const href = accion === accionContacto ? enlace : null
        const esEnlace = href !== null
        return (
          <li
            key={etiqueta}
            className={`flex items-center gap-2 text-sm font-body ${esEnlace ? 'text-club' : 'text-text-secondary'}`}
          >
            <Icono size={14} strokeWidth={1.75} className="shrink-0" role="img" aria-label={etiqueta} />
            {href !== null ? (
              <a
                href={href}
                {...(accion === 'web' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                className="min-w-0 break-words font-medium underline-offset-2 hover:underline"
              >
                {texto}
                {accion === 'web' && <span className="sr-only"> (se abre en una pestaña nueva)</span>}
              </a>
            ) : (
              <span className="min-w-0 break-words">{texto}</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

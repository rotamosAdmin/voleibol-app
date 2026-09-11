import { LucideIcon } from 'lucide-react'

type AccionSecundaria = {
  icono: LucideIcon
  etiqueta: string
  descripcion?: string
  tono: 'club' | 'info'
  href?: string
  onClick?: () => void
  disabled?: boolean
}

type ActionRowProps = {
  acciones: AccionSecundaria[]
}

const TONOS: Record<AccionSecundaria['tono'], string> = {
  club: 'border-club text-club hover:bg-club/5',
  info: 'border-info text-info hover:bg-info/5',
}

/**
 * Fila de acciones secundarias de igual peso visual (reasignar, reportar
 * incidencia) — ver docs/DESIGN.md §20.5. Fondo siempre blanco; el color
 * del borde/icono/texto es el único que distingue cada acción. Nunca se
 * convierten en botón primario.
 */
export default function ActionRow({ acciones }: ActionRowProps) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {acciones.map((accion) => {
        const Icono = accion.icono
        const className = `flex items-center gap-3 rounded-lg border bg-surface px-3 py-2.5 text-left font-body transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${TONOS[accion.tono]}`
        const contenido = (
          <>
            <Icono size={20} className="shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block truncate font-body text-sm font-semibold uppercase tracking-wide">
                {accion.etiqueta}
              </span>
              {accion.descripcion && (
                <span className="block truncate font-body text-xs text-text-secondary">{accion.descripcion}</span>
              )}
            </span>
          </>
        )

        return accion.href ? (
          <a key={accion.etiqueta} href={accion.href} className={className}>
            {contenido}
          </a>
        ) : (
          <button key={accion.etiqueta} type="button" onClick={accion.onClick} disabled={accion.disabled} className={className}>
            {contenido}
          </button>
        )
      })}
    </div>
  )
}

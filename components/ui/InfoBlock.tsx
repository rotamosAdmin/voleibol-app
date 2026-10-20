import { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'

type InfoBlockAccion = {
  label: string
  href?: string
  onClick?: () => void
}

type InfoBlockProps = {
  icono: ReactNode
  titulo: string
  /** "Ver todas" en la cabecera — solo en bloques tipo lista (p. ej. Incidencias recientes). */
  accion?: InfoBlockAccion
  /**
   * `1` por defecto (listas). `2`: rejilla de 2 columnas en desktop/tablet,
   * 1 en móvil — para contenido tipo campo (ver `InfoBlockCampo`), igual
   * que el ejemplo "Datos personales" del mockup.
   */
  columnas?: 1 | 2
  children: ReactNode
}

/**
 * Bloque de información reutilizable dentro de una ficha — componente
 * contractual, ver docs/DESIGN.md §10 "InfoBlock", mockup
 * `docs/mockups/users/components/F055_InfoBlock.png` (issue #284, épica #24
 * F-005.5). Contenedor genérico: no conoce el dominio (persona, equipo,
 * entrenamiento...), el contenido lo compone quien llama vía `children`.
 */
export default function InfoBlock({ icono, titulo, accion, columnas = 1, children }: InfoBlockProps) {
  const contenidoAccion = accion && (
    <>
      {accion.label}
      <ChevronRight size={16} aria-hidden="true" />
    </>
  )

  return (
    <div className="rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex items-center justify-between gap-3 border-b border-club/20 pb-3">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-club/10 text-club" aria-hidden="true">
            {icono}
          </span>
          <h3 className="font-display text-lg font-bold uppercase text-ink">{titulo}</h3>
        </div>
        {accion &&
          (accion.href ? (
            <a href={accion.href} className="flex shrink-0 items-center gap-1 font-body text-sm text-text-secondary hover:text-ink">
              {contenidoAccion}
            </a>
          ) : (
            <button
              type="button"
              onClick={accion.onClick}
              className="flex shrink-0 items-center gap-1 font-body text-sm text-text-secondary hover:text-ink"
            >
              {contenidoAccion}
            </button>
          ))}
      </div>

      <div className={columnas === 2 ? 'mt-4 grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-2' : 'mt-4 flex flex-col gap-3'}>
        {children}
      </div>
    </div>
  )
}

/**
 * Fila icono + etiqueta + valor para contenido tipo campo dentro de
 * `InfoBlock` (p. ej. Fecha de nacimiento, DNI) — mismo estilo que
 * `PersonHeader#FilaDato`, replicado aquí porque `InfoBlock` no conoce el
 * contenido que envuelve.
 */
export function InfoBlockCampo({ icono, etiqueta, children }: { icono: ReactNode; etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-marfil text-text-secondary" aria-hidden="true">
        {icono}
      </span>
      <span className="flex flex-col">
        <span className="font-body text-xs text-text-secondary">{etiqueta}</span>
        <span className="font-body text-sm font-medium text-ink">{children}</span>
      </span>
    </div>
  )
}

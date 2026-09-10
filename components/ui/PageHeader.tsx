import { ReactNode } from 'react'

type PageHeaderProps = {
  titulo: string
  subtitulo?: string
  acciones?: ReactNode
  /**
   * Contenido opcional bajo `subtitulo`, todavía dentro del bloque con
   * borde inferior — p. ej. la fecha completa de Inicio del Entrenador
   * (issue #204), que debe quedar por encima del separador, no debajo.
   */
  contenidoInferior?: ReactNode
  /**
   * Icono opcional a la izquierda del título — p. ej. `CalendarDays` en
   * Inicio del Entrenador (issue #204). El llamador decide tamaño y color
   * (para respetar `lib/design/`, no hay un tamaño fijo aquí).
   */
  icono?: ReactNode
  /**
   * `'h2'` (por defecto, 32px — el resto de páginas que usan `PageHeader`
   * no cambian) o `'h1'` (42px, el tamaño mayor ya documentado en la
   * escala tipográfica de docs/DESIGN.md §4) para pantallas que necesitan
   * más peso, como Inicio del Entrenador.
   */
  tamanoTitulo?: 'h1' | 'h2'
}

/**
 * Título grande + subtítulo + acciones de la página — ver docs/DESIGN.md.
 * La jerarquía la da la tipografía (Oswald mayúsculas, escala H2 = 32px),
 * nunca una tarjeta ni una sombra.
 */
export default function PageHeader({
  titulo,
  subtitulo,
  acciones,
  contenidoInferior,
  icono,
  tamanoTitulo = 'h2',
}: PageHeaderProps) {
  const grande = tamanoTitulo === 'h1'
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
      <div className="flex items-center gap-3">
        {icono && <div className="shrink-0">{icono}</div>}
        <div>
          <h1 className={`font-display uppercase font-bold text-ink leading-tight ${grande ? 'text-[42px]' : 'text-[32px]'}`}>
            {titulo}
          </h1>
          {subtitulo && <p className="mt-1 text-sm font-body text-text-secondary">{subtitulo}</p>}
          {contenidoInferior}
        </div>
      </div>
      {acciones && <div className="flex items-center gap-2">{acciones}</div>}
    </div>
  )
}

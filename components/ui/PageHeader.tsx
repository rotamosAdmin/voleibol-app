import { ReactNode } from 'react'

type PageHeaderProps = {
  titulo: string
  subtitulo?: string
  acciones?: ReactNode
}

/**
 * Título grande + subtítulo + acciones de la página — ver docs/DESIGN.md.
 * La jerarquía la da la tipografía (Oswald mayúsculas, escala H2 = 32px),
 * nunca una tarjeta ni una sombra.
 */
export default function PageHeader({ titulo, subtitulo, acciones }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
      <div>
        <h1 className="font-display uppercase text-[32px] font-bold text-ink leading-tight">{titulo}</h1>
        {subtitulo && <p className="mt-1 text-sm font-body text-text-secondary">{subtitulo}</p>}
      </div>
      {acciones && <div className="flex items-center gap-2">{acciones}</div>}
    </div>
  )
}

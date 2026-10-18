import { FileText } from 'lucide-react'

type EnlaceActaProps = {
  url: string
  /**
   * `fila`: «Acta» discreto junto al resultado de una fila de partido.
   * `detalle`: «Ver acta» bajo el marcador del detalle de un partido jugado.
   */
  variante?: 'fila' | 'detalle'
  className?: string
}

/**
 * Enlace al acta de un partido finalizado en la web del organizador
 * (feature #860). Se abre en una pestaña nueva. Solo se pinta con `actaUrl`
 * (la consulta ya lo deja en `null` si el partido no está finalizado o el
 * organizador no ofrece acta). Es un `<a>`: en una fila que es un botón va
 * al lado del botón, nunca dentro.
 */
export default function EnlaceActa({ url, variante = 'fila', className = '' }: EnlaceActaProps) {
  const detalle = variante === 'detalle'
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title="Ver acta del partido (se abre en una pestaña nueva)"
      className={`inline-flex shrink-0 items-center gap-1 rounded-lg font-body font-medium text-club hover:underline ${
        detalle ? 'min-h-11 px-2 text-sm' : 'min-h-9 px-2 text-xs'
      } ${className}`}
    >
      <FileText size={detalle ? 16 : 14} strokeWidth={1.75} aria-hidden="true" />
      {detalle ? 'Ver acta' : 'Acta'}
      <span className="sr-only"> del partido (se abre en una pestaña nueva)</span>
    </a>
  )
}

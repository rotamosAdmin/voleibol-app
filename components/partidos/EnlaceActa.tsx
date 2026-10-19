'use client'

import { useState } from 'react'
import { FileText } from 'lucide-react'
import ContenidoActaPartidoLiga from '@/components/ligas/ContenidoActaPartidoLiga'
import Modal from '@/components/ui/Modal'
import type { ActaLigaClub } from '@/lib/partidos/actaLiga'

type EnlaceActaProps = {
  /** Acta en la web del organizador (federaciones). Sin `url` ni `actaLiga` no se pinta nada. */
  url?: string | null
  /** Feature #877: acta de una liga del club, que se abre en un `Modal` sin salir de la pantalla. */
  actaLiga?: ActaLigaClub | null
  /**
   * `fila`: «Acta» discreto junto al resultado de una fila de partido.
   * `detalle`: «Ver acta» bajo el marcador del detalle de un partido jugado.
   */
  variante?: 'fila' | 'detalle'
  className?: string
}

/**
 * Enlace al acta de un partido finalizado (feature #860). Con `url` se abre
 * la web del organizador en una pestaña nueva. Con `actaLiga` (feature #877,
 * partidos de las ligas del club) es un botón que abre el acta en un `Modal`,
 * con los mismos iconos, texto y estilo. Solo se pinta si hay acta (la
 * consulta ya lo deja en `null` si el partido no está finalizado o el
 * organizador no ofrece acta). En una fila que es un botón va al lado del
 * botón, nunca dentro.
 */
export default function EnlaceActa({ url, actaLiga, variante = 'fila', className = '' }: EnlaceActaProps) {
  const [abierta, setAbierta] = useState(false)
  const detalle = variante === 'detalle'
  const clase = `inline-flex shrink-0 items-center gap-1 rounded-lg font-body font-medium text-club hover:underline ${
    detalle ? 'min-h-11 px-2 text-sm' : 'min-h-9 px-2 text-xs'
  } ${className}`
  const contenido = (
    <>
      <FileText size={detalle ? 16 : 14} strokeWidth={1.75} aria-hidden="true" />
      {detalle ? 'Ver acta' : 'Acta'}
    </>
  )

  if (url) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" title="Ver acta del partido (se abre en una pestaña nueva)" className={clase}>
        {contenido}
        <span className="sr-only"> del partido (se abre en una pestaña nueva)</span>
      </a>
    )
  }
  if (!actaLiga) return null

  return (
    <>
      <button type="button" onClick={() => setAbierta(true)} title="Ver acta del partido" className={clase}>
        {contenido}
        <span className="sr-only"> del partido</span>
      </button>
      {abierta && (
        // La modal cuelga de un portal, pero sus clics burbujean por el árbol de React hasta la fila.
        <span onClick={(e) => e.stopPropagation()}>
          <Modal titulo="Acta del partido" onCerrar={() => setAbierta(false)} ancho="md" conCerrar>
            <div className="flex flex-col gap-4 pr-8">
              <p className="font-body text-sm text-text-secondary">
                {actaLiga.localNombre} - {actaLiga.visitanteNombre}
              </p>
              <ContenidoActaPartidoLiga acta={actaLiga} />
            </div>
          </Modal>
        </span>
      )}
    </>
  )
}

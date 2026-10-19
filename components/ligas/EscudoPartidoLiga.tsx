'use client'

import { useState } from 'react'
import { Shield } from 'lucide-react'

/**
 * Escudo del club de un equipo de un partido de liga (feature #875): la URL de
 * Storage del club (`PartidoLigaVista.localEscudoUrl`/`visitanteEscudoUrl`) o
 * `Shield` si no tiene o no carga. `tamano="fila"` es el de las filas de
 * partido (como `EscudoEquipo grande`) y `"detalle"` el del detalle, dentro de
 * una caja con borde.
 */
export default function EscudoPartidoLiga({ url, nombre, tamano = 'fila' }: { url: string | null; nombre: string; tamano?: 'fila' | 'detalle' }) {
  const [fallo, setFallo] = useState(false)
  const detalle = tamano === 'detalle'
  const caja = detalle ? 'h-14 w-14 rounded-lg border border-line bg-surface p-1' : 'h-7 w-7'

  return (
    <span className={`flex ${caja} shrink-0 items-center justify-center overflow-hidden`}>
      {url && !fallo ? (
        // eslint-disable-next-line @next/next/no-img-element -- escudo ya guardado en Storage
        <img src={url} alt={`Escudo de ${nombre}`} onError={() => setFallo(true)} className="h-full w-full object-contain" />
      ) : (
        <Shield size={detalle ? 28 : 22} strokeWidth={1.75} className="text-text-secondary" aria-label={`${nombre} sin escudo`} />
      )}
    </span>
  )
}

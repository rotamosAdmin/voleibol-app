import type { PatrocinadorVisible } from '@/lib/patrocinadores'
import CarruselPatrocinadores from './CarruselPatrocinadores'

/**
 * Franja de patrocinadores al final del contenido (feature #815): línea
 * `border-line` y logotipos, sin título, tarjeta ni fondo. La línea es parte
 * de la franja: sin patrocinadores no pinta nada y no queda una franja vacía.
 *
 * Extraída de `PatrocinadoresPie` (app, lee la base de datos) y reutilizada
 * tal cual en la web pública (bugfix #823, lee `datos.json`).
 */
export default function FranjaPatrocinadores({ patrocinadores }: { patrocinadores: PatrocinadorVisible[] }) {
  if (patrocinadores.length === 0) return null
  return (
    <div className="mt-10 border-t border-line pt-4">
      <CarruselPatrocinadores patrocinadores={patrocinadores} variante="pie" />
    </div>
  )
}

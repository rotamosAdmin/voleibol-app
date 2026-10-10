'use client'

import { Trophy } from 'lucide-react'
import SegmentTabs from '@/components/ui/SegmentTabs'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { usePathname } from 'next/navigation'

type PestanasPartidosProps = {
  /** Ruta de la pestaña Partidos (`/entrenador/partido` o `/admin/partidos`); Clasificación cuelga de ella. */
  base: string
}

/**
 * Pestañas Partidos / Clasificación del módulo Partidos (feature #704,
 * épica #703 · mockup `public/Mocks/matches/Partidos_Entrenador_Desktop.png`),
 * compartidas por Entrenador y Administración. Cada pestaña es su propia
 * ruta, como las de Ajustes (feature #670): enlaces directos y "atrás" del
 * navegador. No va en un `layout.tsx` porque el detalle de un partido
 * (`/entrenador/partido/[id]`) cuelga de la misma ruta y no lleva pestañas.
 *
 * La activa sale de la URL comparando exacto (no `useHrefActivo`): `base`
 * es prefijo de `base/clasificacion`, y aquí solo se pinta en esas dos.
 */
export default function PestanasPartidos({ base }: PestanasPartidosProps) {
  // Sin la barra final: la web pública (feature #728, `trailingSlash`) sirve
  // `/<slug>/clasificacion/`; la app, sin barra.
  const pathname = usePathname().replace(/(.)\/$/, '$1')
  const hrefClasificacion = `${base}/clasificacion`
  return (
    <SegmentTabs
      variante="bloque"
      activa={pathname === hrefClasificacion ? 'clasificacion' : 'partidos'}
      opciones={[
        { id: 'partidos', etiqueta: 'Partidos', icono: <VolleyballIcon size={20} />, href: base },
        { id: 'clasificacion', etiqueta: 'Clasificación', icono: <Trophy size={20} strokeWidth={1.75} />, href: hrefClasificacion },
      ]}
    />
  )
}

import { abreviaturaCapitania, etiquetaCapitania, type Capitania } from '@/lib/capitaniaEquipo'

/**
 * Distintivo de capitanía junto al nombre de un deportista (feature #640):
 * "C" (capitán/a, verde sólido) o "SC" (subcapitán/a, contorno verde) — el
 * verde identifica (docs/DESIGN.md §1). El nombre accesible y el `title`
 * dan la etiqueta completa según el género del equipo. Usado en la ficha
 * del equipo de Administración y en el detalle "Mi equipo".
 */
export default function DistintivoCapitania({ capitania, generoEquipo }: { capitania: Capitania; generoEquipo: string | null }) {
  const etiqueta = etiquetaCapitania(capitania, generoEquipo)
  return (
    <span
      title={etiqueta}
      aria-label={etiqueta}
      role="img"
      className={`inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 font-body text-[10px] font-bold leading-none ${
        capitania === 'capitan' ? 'bg-club text-white' : 'border border-club text-club'
      }`}
    >
      {abreviaturaCapitania(capitania)}
    </span>
  )
}

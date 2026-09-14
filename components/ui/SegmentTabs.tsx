import { ReactNode } from 'react'

type SegmentTabsOpcion = {
  id: string
  etiqueta: string
  icono: ReactNode
}

type SegmentTabsProps = {
  opciones: SegmentTabsOpcion[]
  activa: string
  onCambiar: (id: string) => void
}

/**
 * Control segmentado tipo píldora — issue #276, mockup
 * `F055_SegmentTabs.png`. Distinto de `TopTabs` (§9 de docs/DESIGN.md):
 * `TopTabs` navega por `href` con indicador inferior verde; `SegmentTabs`
 * cambia estado local dentro de la misma pantalla (pestañas
 * Entrenadores/Deportistas/Familias de `/admin/personas`), sin tocar la URL.
 */
export default function SegmentTabs({ opciones, activa, onCambiar }: SegmentTabsProps) {
  return (
    <div className="flex flex-wrap gap-2">
      {opciones.map((opcion) => {
        const seleccionada = opcion.id === activa
        return (
          <button
            key={opcion.id}
            type="button"
            onClick={() => onCambiar(opcion.id)}
            aria-pressed={seleccionada}
            className={`flex h-11 items-center gap-2 rounded-full px-4 text-sm font-medium font-body transition-colors ${
              seleccionada
                ? 'bg-club text-white'
                : 'bg-surface text-text-secondary border border-line hover:text-ink'
            }`}
          >
            {opcion.icono}
            {opcion.etiqueta}
          </button>
        )
      })}
    </div>
  )
}

import { ReactNode } from 'react'
import Link from 'next/link'

type SegmentTabsOpcion = {
  id: string
  etiqueta: string
  icono?: ReactNode
  /**
   * Feature #670 (pestañas de Ajustes): con `href`, la pestaña es un
   * enlace — misma píldora, pero navega por URL (enlaces directos y
   * "atrás" del navegador) en vez de cambiar estado local. `activa` la
   * calcula quien llama a partir de la ruta (`useHrefActivo`).
   */
  href?: string
}

type SegmentTabsProps = {
  opciones: SegmentTabsOpcion[]
  activa: string
  /** Obligatorio salvo que todas las opciones lleven `href`. */
  onCambiar?: (id: string) => void
  /**
   * `'pildora'` (por defecto): fondo `bg-club` en la pestaña activa, mismo
   * comportamiento que antes de la issue #441. `'subrayado'`: sin fondo,
   * borde inferior `border-club` en la activa — mismo lenguaje visual que
   * `TopTabs`, pero como botón de estado local (mockup `miEquipo.png`/
   * `detalleMiEquipo.png`, `MiEquipoCard`/`DetalleMiEquipoModal`), no
   * navegación por `href`.
   */
  variante?: 'pildora' | 'subrayado'
}

/**
 * Control de pestañas en estado local — issue #276, mockup
 * `F055_SegmentTabs.png`. Distinto de `TopTabs` (§9 de docs/DESIGN.md):
 * `TopTabs` navega por `href` con indicador inferior verde; `SegmentTabs`
 * cambia estado local dentro de la misma pantalla (pestañas
 * Entrenadores/Deportistas/Familias de `/admin/personas`), sin tocar la URL
 * — salvo las opciones con `href` (feature #670), que son enlaces con la
 * misma píldora.
 */
export default function SegmentTabs({ opciones, activa, onCambiar, variante = 'pildora' }: SegmentTabsProps) {
  if (variante === 'subrayado') {
    return (
      <div className="flex flex-wrap gap-5 border-b border-line">
        {opciones.map((opcion) => {
          const seleccionada = opcion.id === activa
          return (
            <button
              key={opcion.id}
              type="button"
              onClick={() => onCambiar?.(opcion.id)}
              aria-pressed={seleccionada}
              className={`flex h-11 items-center gap-2 border-b-2 font-body text-sm font-medium transition-colors ${
                seleccionada ? 'border-club text-ink font-semibold' : 'border-transparent text-text-secondary hover:text-ink'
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

  return (
    <div className="flex flex-wrap gap-2">
      {opciones.map((opcion) => {
        const seleccionada = opcion.id === activa
        const clases = `flex h-11 items-center gap-2 rounded-full px-4 text-sm font-medium font-body transition-colors ${
          seleccionada
            ? 'bg-club text-white'
            : 'bg-surface text-text-secondary border border-line hover:text-ink'
        }`
        if (opcion.href) {
          return (
            <Link key={opcion.id} href={opcion.href} aria-current={seleccionada ? 'page' : undefined} className={clases}>
              {opcion.icono}
              {opcion.etiqueta}
            </Link>
          )
        }
        return (
          <button
            key={opcion.id}
            type="button"
            onClick={() => onCambiar?.(opcion.id)}
            aria-pressed={seleccionada}
            className={clases}
          >
            {opcion.icono}
            {opcion.etiqueta}
          </button>
        )
      })}
    </div>
  )
}

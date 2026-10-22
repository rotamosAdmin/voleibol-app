import Link from 'next/link'
import type { ReactNode } from 'react'
import { CalendarDays, ChevronDown } from 'lucide-react'
import { CampoFilterBar, CLASE_SELECT_FILTRO } from '@/components/ui/FilterBar'
import WeekSelector from '@/components/ui/WeekSelector'
import SelectorSemanaCuadrante from '@/components/cuadrante/SelectorSemanaCuadrante'
import { TODOS } from '@/lib/partidos/filtrosPartidos'
import type { IntervaloPartidos } from '@/lib/partidos/intervaloPartidos'

/** Feature #807: Jornada, la primera. */
const OPCIONES_INTERVALO: { id: IntervaloPartidos; etiqueta: string }[] = [
  { id: 'jornada', etiqueta: 'Jornada' },
  { id: 'semana', etiqueta: 'Semana' },
  { id: 'mes', etiqueta: 'Mes' },
  { id: 'temporada', etiqueta: 'Temporada' },
]

export type NavegacionJornada = { vista: string | null; anterior: string | null; siguiente: string | null }

export type NavegacionPeriodo = {
  etiqueta: string
  hoy: ((clase: string) => ReactNode) | null
  campo: (fluido: boolean) => ReactNode
}

type Args = {
  intervalo: IntervaloPartidos
  /** Semana/mes: texto del selector `‹ Hoy ›` e inicio (YYYY-MM-DD) del intervalo anterior/siguiente. Temporada y Jornada: `null`. */
  navegacion: { rangoTexto: string; inicioAnterior: string; inicioSiguiente: string } | null
  navegacionJornada: NavegacionJornada | null
  temporadaNombre: string | null
  href: (cambios: { inicio?: string | null }) => string
  cambiarJornada: (jornada: string) => void
}

/**
 * Navegación del periodo mostrado: rótulo («Semana», «Mes», «Jornada» o
 * «Temporada»), «Hoy» y campo (`‹ Semana ›`/`‹ Mes ›`/`‹ Jornada N ›`, o
 * «Temporada X» sin flechas). En escritorio va junto a Periodo en la
 * `FilterBar`; en móvil (feature #810), fuera del panel «Filtros», con el
 * rótulo convertido en el selector de periodo. `null` sin temporada activa
 * (Temporada y Jornada).
 */
export function construirNavegacionPeriodo({ intervalo, navegacion, navegacionJornada, temporadaNombre, href, cambiarJornada }: Args): NavegacionPeriodo | null {
  if (navegacion) {
    const unidad = intervalo === 'mes' ? 'Mes' : 'Semana'
    return {
      etiqueta: unidad,
      hoy: (clase) => (
        <Link href={href({})} className={clase}>
          Hoy
        </Link>
      ),
      campo: (fluido) => (
        <SelectorSemanaCuadrante
          rangoTexto={navegacion.rangoTexto}
          hrefAnterior={href({ inicio: navegacion.inicioAnterior })}
          hrefSiguiente={href({ inicio: navegacion.inicioSiguiente })}
          hrefHoy={href({})}
          unidad={unidad}
          variante="campo"
          fluido={fluido}
        />
      ),
    }
  }
  if (!temporadaNombre) return null
  if (navegacionJornada) {
    return {
      etiqueta: 'Jornada',
      hoy: (clase) => (
        <button type="button" onClick={() => cambiarJornada(TODOS)} className={clase}>
          Hoy
        </button>
      ),
      campo: (fluido) => (
        <WeekSelector
          rangoTexto={navegacionJornada.vista ? `Jornada ${navegacionJornada.vista}` : 'Sin jornadas'}
          onAnterior={() => navegacionJornada.anterior && cambiarJornada(navegacionJornada.anterior)}
          onSiguiente={() => navegacionJornada.siguiente && cambiarJornada(navegacionJornada.siguiente)}
          sinAnterior={!navegacionJornada.anterior}
          sinSiguiente={!navegacionJornada.siguiente}
          unidad="Jornada"
          variante="campo"
          fluido={fluido}
        />
      ),
    }
  }
  return {
    etiqueta: 'Temporada',
    hoy: null,
    campo: () => (
      <span className="flex h-11 min-w-0 items-center gap-2 rounded-lg border border-line bg-surface px-3 font-body text-sm text-ink">
        <CalendarDays size={16} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
        <span className="truncate">Temporada {temporadaNombre}</span>
      </span>
    ),
  }
}

type PropsSelector = { intervalo: IntervaloPartidos; onCambiar: (nuevo: IntervaloPartidos) => void }

// Feature #704: Periodo y semana/mes con la misma anatomía que los
// filtros (rótulo + campo de 44 px con borde), no píldoras.
export function SelectorPeriodo({ intervalo, onCambiar }: PropsSelector) {
  return (
    <CampoFilterBar etiqueta="Periodo">
      <select aria-label="Periodo" value={intervalo} onChange={(e) => onCambiar(e.target.value as IntervaloPartidos)} className={CLASE_SELECT_FILTRO}>
        {OPCIONES_INTERVALO.map((opcion) => (
          <option key={opcion.id} value={opcion.id}>
            {opcion.etiqueta}
          </option>
        ))}
      </select>
    </CampoFilterBar>
  )
}

/**
 * Periodo en móvil (feature #810): fuera del panel «Filtros», que solo
 * cuenta y aplica filtros. El rótulo del campo de navegación es el propio
 * selector de periodo («Semana ▾», más visible que un rótulo y sin un
 * desplegable más), con «Hoy» a la derecha y el campo debajo.
 */
export function PeriodoMovil({ intervalo, onCambiar, periodo }: PropsSelector & { periodo: NavegacionPeriodo | null }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center">
        <span className="relative flex items-center">
          <select
            aria-label="Periodo"
            value={intervalo}
            onChange={(e) => onCambiar(e.target.value as IntervaloPartidos)}
            className="h-11 cursor-pointer appearance-none bg-transparent pr-6 [field-sizing:content] font-body text-[15px] font-semibold text-ink focus-visible:outline-2 focus-visible:outline-club"
          >
            {OPCIONES_INTERVALO.map((opcion) => (
              <option key={opcion.id} value={opcion.id}>
                {opcion.etiqueta}
              </option>
            ))}
          </select>
          <ChevronDown size={18} strokeWidth={1.75} className="pointer-events-none absolute right-0 text-club" aria-hidden="true" />
        </span>
        {periodo?.hoy && <span className="ml-auto pl-3">{periodo.hoy('flex h-11 items-center font-body text-sm font-medium text-club hover:underline')}</span>}
      </div>
      {periodo?.campo(true)}
    </div>
  )
}

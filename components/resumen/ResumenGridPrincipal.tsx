'use client'

import { ReactNode, useEffect, useRef, useState } from 'react'
import BloqueHoyEnElClub from './BloqueHoyEnElClub'
import type { AgendaHoyEntrada } from '@/lib/resumen/obtenerAgendaHoy'

type ResumenGridPrincipalProps = {
  fechaLarga: string
  hrefCuadrante: string
  entradas: AgendaHoyEntrada[]
  accesosRapidos: ReactNode
  operacionesPendientes: ReactNode
  proximosPartidos: ReactNode
  resumenSemanal: ReactNode
}

const CONSULTA_DESKTOP = '(min-width: 1024px)'
const GAP_PX = 24 // gap-6 de Tailwind, mismo valor que el `gap-6`/`lg:gap-6` de abajo

/**
 * Compone la columna izquierda ("Hoy en el club" + "Accesos rápidos") y la
 * derecha ("Operaciones pendientes", "Próximos partidos", "Esta semana")
 * del Resumen (issue #427): la izquierda debe ocupar en total la misma
 * altura que la derecha (que se queda intacta, sin huecos), con "Accesos
 * rápidos" conservando su alto natural y "Hoy en el club" quedándose el
 * resto (con scroll interno si no cabe).
 *
 * Cada columna es una única caja flex (`lg:flex lg:flex-col`), NO dos
 * columnas de un mismo grid compartiendo filas por `row-start`/`row-span`
 * como en el primer intento: si "Hoy en el club" solo comparte fila con
 * "Operaciones pendientes" + "Próximos partidos" pero su altura calculada
 * tiene en cuenta también "Esta semana" (que vive en otra fila), el propio
 * CSS Grid "infla" esas filas para hacerle sitio al elemento que las
 * abarca — eso es justo lo que dejaba huecos en ambas columnas. Con cada
 * columna como caja independiente (una sola celda del grid exterior, sin
 * `row-span`), ninguna puede arrastrar a la otra: cada una mide solo su
 * propio contenido.
 *
 * CSS por sí solo tampoco puede expresar "mi altura = la altura natural de
 * mi hermano, pero mi propio contenido no debe hacer crecer esa altura"
 * (con `align-items` a `stretch`, el valor por defecto, ambas cajas
 * contribuyen igual al alto de la fila) — de ahí `ResizeObserver` (primer
 * uso en la app): se mide la altura ya renderizada de la caja derecha y de
 * "Accesos rápidos", y se aplica el resto como alto explícito a "Hoy en el
 * club". `lg:items-start` evita que Grid estire ninguna caja mientras el
 * cálculo no ha corrido todavía (si no, la medición de la derecha quedaría
 * contaminada por el alto, aún sin ajustar, de "Hoy en el club"). Solo en
 * desktop/tablet (`lg`); en móvil cada bloque conserva su alto natural.
 *
 * `contents`/`lg:flex`: en móvil cada caja desaparece como caja (sus hijos
 * pasan a ser ítems directos del grid de una sola columna, en su orden de
 * `order-*`) para que el apilado siga siendo Hoy en el club, Operaciones
 * pendientes, Próximos partidos, Esta semana, Accesos rápidos — el orden
 * documentado — aunque en desktop "Hoy en el club" y "Accesos rápidos"
 * vivan juntos en la misma caja de columna.
 */
export default function ResumenGridPrincipal({
  fechaLarga,
  hrefCuadrante,
  entradas,
  accesosRapidos,
  operacionesPendientes,
  proximosPartidos,
  resumenSemanal,
}: ResumenGridPrincipalProps) {
  const derechaRef = useRef<HTMLDivElement>(null)
  const accesosRef = useRef<HTMLDivElement>(null)
  const [alturaHoy, setAlturaHoy] = useState<number | undefined>(undefined)

  useEffect(() => {
    const mql = window.matchMedia(CONSULTA_DESKTOP)

    function recalcular() {
      if (!mql.matches || !derechaRef.current || !accesosRef.current) {
        setAlturaHoy(undefined)
        return
      }
      const disponible = derechaRef.current.offsetHeight - accesosRef.current.offsetHeight - GAP_PX
      setAlturaHoy(disponible > 0 ? disponible : undefined)
    }

    recalcular()

    const ro = new ResizeObserver(recalcular)
    ;[derechaRef, accesosRef].forEach((ref) => {
      if (ref.current) ro.observe(ref.current)
    })
    mql.addEventListener('change', recalcular)

    return () => {
      ro.disconnect()
      mql.removeEventListener('change', recalcular)
    }
  }, [])

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[3fr_2fr] lg:items-start">
      <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
        <div className="order-1 min-w-0">
          <BloqueHoyEnElClub
            fechaLarga={fechaLarga}
            hrefCuadrante={hrefCuadrante}
            entradas={entradas}
            alturaMaxima={alturaHoy}
          />
        </div>

        <div ref={accesosRef} className="order-5 min-w-0">
          {accesosRapidos}
        </div>
      </div>

      <div ref={derechaRef} className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
        <div className="order-2 min-w-0">{operacionesPendientes}</div>
        <div className="order-3 min-w-0">{proximosPartidos}</div>
        {resumenSemanal && <div className="order-4 min-w-0">{resumenSemanal}</div>}
      </div>
    </div>
  )
}

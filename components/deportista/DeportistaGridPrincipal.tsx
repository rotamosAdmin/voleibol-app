'use client'

import { ReactNode, useEffect, useRef, useState } from 'react'

type DeportistaGridPrincipalProps = {
  miSemana: ReactNode
  /**
   * Nodo único ya construido en `PaginaDeportista` con la fila completa
   * "Mi equipo"/"Clasificación" (sus 2 tarjetas como hijos JSX literales de
   * un mismo `<div className="grid ... sm:grid-cols-2 ... flex-1">`, no
   * como props sueltas): un primer intento pasaba `miEquipo`/`clasificacion`
   * como dos props separadas y las combinaba aquí con `cloneElement` (para
   * poder darles `key` sin duplicar la fila entera) — rompía en runtime
   * ("Element type is invalid... got: undefined"), porque `MiEquipoCard` es
   * `'use client'`: clonar en el cliente un elemento que ya cruzó el límite
   * servidor/cliente no es seguro. Con un único nodo ya montado no hace
   * falta `key` (dos hijos JSX literales en el mismo `<div>`, igual que
   * antes de este refactor) ni clonar nada — aquí solo se envuelve en un
   * `flex flex-col` con el alto mínimo calculado; como ese `<div>` interior
   * ya trae `flex-1` desde `PaginaDeportista`, se estira para llenarlo, y
   * al ser cada tarjeta el grid item directo de *ese* `<div>` (sin cambios
   * respecto a antes), `align-items: stretch` (por defecto) sigue
   * estirando cada una — dejando espacio en blanco al final en vez de
   * encoger.
   */
  miEquipoClasificacion: ReactNode
  proximosPartidos: ReactNode
  ultimosResultados: ReactNode
}

const CONSULTA_DESKTOP = '(min-width: 1024px)'
const GAP_PX = 16 // gap-4 de Tailwind, mismo valor que el resto de gaps de este layout

/**
 * Compone la columna izquierda ("Mi semana" + fila "Mi equipo"/
 * "Clasificación") y la derecha ("Tus próximos partidos" + "Últimos
 * resultados") del Dashboard del Deportista (issue #510). Revierte, a
 * petición explícita del usuario, la decisión original de la #433 de no
 * sincronizar alturas entre columnas (docs/DESIGN.md §"Deportista (épica
 * #430)"): al retirar `AccesosRapidosCard` la columna izquierda quedó
 * visiblemente más corta, dejando el final de ambas columnas desalineado.
 *
 * Mismo patrón ya usado en `ResumenGridPrincipal` (issue #427): cada
 * columna es una única caja flex independiente (nunca dos columnas de un
 * mismo grid compartiendo filas por `row-start`/`row-span`, eso deja
 * huecos), con `ResizeObserver` (no hay forma de expresar en CSS puro "mi
 * altura = la de mi hermano, sin que mi contenido la infle") midiendo la
 * altura ya renderizada de la columna derecha y de "Mi semana", y aplicando
 * el resto como alto mínimo explícito al `<div>` que envuelve
 * `miEquipoClasificacion` (ver ese prop más abajo) — a diferencia de "Hoy
 * en el club" en el Resumen (que absorbe el resto con scroll interno), aquí
 * no hace falta scroll: como cada tarjeta de esa fila sigue siendo,
 * puertas adentro, el grid item directo del `<div>` construido en
 * `PaginaDeportista` (`align-items: stretch`, el valor por defecto), estirar
 * el envoltorio (vía `flex-1` en ese `<div>` interior) ya estira cada
 * tarjeta, dejando espacio en blanco al final en vez de encoger — mismo
 * criterio que `filasMinimas` de `CalendarioPartidosCard` (misma issue
 * #510) en la columna derecha. `lg:items-start` evita que Grid estire nada
 * mientras el cálculo no ha corrido todavía. Solo en desktop/tablet (`lg`);
 * en móvil cada bloque conserva su alto natural, apilado en el orden
 * documentado.
 */
export default function DeportistaGridPrincipal({
  miSemana,
  miEquipoClasificacion,
  proximosPartidos,
  ultimosResultados,
}: DeportistaGridPrincipalProps) {
  const derechaRef = useRef<HTMLDivElement>(null)
  const miSemanaRef = useRef<HTMLDivElement>(null)
  const [alturaFila, setAlturaFila] = useState<number | undefined>(undefined)

  useEffect(() => {
    const mql = window.matchMedia(CONSULTA_DESKTOP)

    function recalcular() {
      if (!mql.matches || !derechaRef.current || !miSemanaRef.current) {
        setAlturaFila(undefined)
        return
      }
      const disponible = derechaRef.current.offsetHeight - miSemanaRef.current.offsetHeight - GAP_PX
      setAlturaFila(disponible > 0 ? disponible : undefined)
    }

    recalcular()

    const ro = new ResizeObserver(recalcular)
    ;[derechaRef, miSemanaRef].forEach((ref) => {
      if (ref.current) ro.observe(ref.current)
    })
    mql.addEventListener('change', recalcular)

    return () => {
      ro.disconnect()
      mql.removeEventListener('change', recalcular)
    }
  }, [])

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.7fr_1fr] lg:items-start">
      <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
        <div ref={miSemanaRef} className="order-1 min-w-0">
          {miSemana}
        </div>
        <div
          className="order-2 flex min-w-0 flex-col"
          style={alturaFila ? { minHeight: alturaFila } : undefined}
        >
          {miEquipoClasificacion}
        </div>
      </div>

      <div ref={derechaRef} className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
        <div className="order-3 min-w-0">{proximosPartidos}</div>
        <div className="order-4 min-w-0">{ultimosResultados}</div>
      </div>
    </div>
  )
}

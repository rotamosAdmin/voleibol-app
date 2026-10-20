'use client'

import { ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronUp, ChevronDown, ChevronsUpDown, ChevronLeft, ChevronRight as ChevronRightIcon } from 'lucide-react'

export type DataTableOrden = { columnaId: string; direccion: 'asc' | 'desc' }

export type DataTableColumna<T> = {
  id: string
  etiqueta: string
  render: (fila: T) => ReactNode
  ordenable?: boolean
  valorOrden?: (fila: T) => string | number
}

type DataTableProps<T> = {
  columnas: DataTableColumna<T>[]
  filas: T[]
  claveFila: (fila: T) => string
  accionesPorFila?: (fila: T) => ReactNode
  /**
   * Si se indica, toda la fila navega ahí (issue #297) — mismo patrón que
   * `DataCard`/`PersonHeader#equipoHref`: `ChevronRight` al final de la
   * fila. Las acciones de `accionesPorFila` detienen la propagación del
   * click para no disparar la navegación al usarlas.
   */
  filaHref?: (fila: T) => string | undefined
  /**
   * Feature #267: pulsar la fila (fuera de sus acciones) hace esto, p. ej.
   * abrir el detalle en un `Modal`; alternativa a `filaHref` cuando no hay ruta.
   */
  alPulsarFila?: (fila: T) => void
  /**
   * Tarjeta de una fila para la vista móvil (`md:hidden`) — si no se pasa,
   * la tabla queda envuelta en `overflow-x-auto` como única adaptación
   * móvil (suficiente para tablas futuras sin mockup de tarjeta propio).
   */
  renderMobile?: (fila: T) => ReactNode
  estadoVacio: ReactNode
  pageSize?: number
  /**
   * Selección múltiple (issue #567, acciones masivas en Operaciones):
   * casilla al principio de cada fila/tarjeta y, en la cabecera (o encima
   * de las tarjetas en móvil), una casilla que marca/desmarca TODAS las
   * `filas` — también las de otras páginas, no solo la visible. El estado
   * lo guarda quien monta la tabla (ids de `claveFila`).
   */
  seleccion?: {
    seleccionadas: string[]
    onCambiar: (ids: string[]) => void
    /** Nombre accesible de cada fila para su casilla, p. ej. su descripción. */
    etiquetaFila: (fila: T) => string
  }
  /**
   * Ordenación controlada desde fuera (feature #632, pantalla de Partidos):
   * quien monta la tabla guarda el orden y entrega `filas` ya ordenadas; la
   * tabla solo pinta el indicador de las cabeceras `ordenable` y avisa con
   * `onCambiar` al pulsarlas (mismo ciclo asc → desc → sin orden). Para
   * cuando el orden debe vivir fuera de la tabla, p. ej. en la URL junto a
   * los filtros. Sin esta prop, la ordenación sigue siendo interna.
   */
  ordenExterno?: {
    orden: DataTableOrden | null
    onCambiar: (orden: DataTableOrden | null) => void
  }
  /**
   * Rótulos de la cabecera (feature #753): `mayusculas` (por defecto, como
   * siempre: 12 px seminegrita en mayúsculas, `text-text-secondary`) o
   * `texto` — tal cual se escriben, 14 px, `text-ink` — para tablas
   * pequeñas dentro de una tarjeta («Equipos destacados» de Temporadas,
   * como el mockup).
   */
  cabecera?: 'mayusculas' | 'texto'
  /**
   * Feature #843 (Pabellones y canchas, mockup
   * `gestionPabellones_Desktop.png`): nombre en plural de lo que lista
   * («pabellones»). Con él, el pie muestra siempre «Mostrando 1 - 7 de 7
   * pabellones» (los botones de página solo si hay más de una); sin él, el
   * pie sigue siendo «Página x de y» y solo aparece con más de una página.
   */
  unidades?: string
}

const CLASE_CABECERA = {
  mayusculas: 'text-xs font-semibold uppercase tracking-wide text-text-secondary',
  texto: 'text-sm font-medium text-ink',
} as const

function CasillaSeleccionarTodas({ marcadas, total, onCambiar }: { marcadas: number; total: number; onCambiar: () => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const indeterminada = marcadas > 0 && marcadas < total
  // `indeterminate` no existe como atributo HTML, solo como propiedad del DOM.
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminada
  }, [indeterminada])

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={total > 0 && marcadas === total}
      onChange={onCambiar}
      aria-label="Seleccionar todas"
      className="h-4 w-4 accent-club"
    />
  )
}

/**
 * Tabla administrativa — ver docs/DESIGN.md §12 (cabecera marfil/12px
 * semibold, filas 44–52px, hover suave, acciones a la derecha, nunca
 * convertida en tarjetas por defecto). Construida por primera vez en la
 * issue #276 (épica #24, F-005.1) — referencia para #206/#207 (épica #72).
 *
 * Ordenación y paginación son enteramente client-side (los listados de
 * este proyecto son de escala de club, no miles de filas) — sin llamada a
 * servidor. En móvil monta a la vez la tabla (oculta por CSS) y la lista de
 * tarjetas de `renderMobile`, igual que `WeekGridDesktop`/`WeekGridMobile`:
 * decisión por CSS (`hidden md:table` / `md:hidden`), nunca por
 * `matchMedia`, para no parpadear al hidratar.
 */
export default function DataTable<T>({
  columnas,
  filas,
  claveFila,
  accionesPorFila,
  filaHref,
  alPulsarFila,
  renderMobile,
  estadoVacio,
  pageSize = 10,
  seleccion,
  ordenExterno,
  cabecera = 'mayusculas',
  unidades,
}: DataTableProps<T>) {
  const router = useRouter()
  const [ordenInterno, setOrdenInterno] = useState<DataTableOrden | null>(null)
  const orden = ordenExterno ? ordenExterno.orden : ordenInterno
  const [pagina, setPagina] = useState(0)

  const filasOrdenadas = useMemo(() => {
    if (ordenExterno || !orden) return filas
    const columna = columnas.find((c) => c.id === orden.columnaId)
    if (!columna?.valorOrden) return filas
    const factor = orden.direccion === 'asc' ? 1 : -1
    return [...filas].sort((a, b) => {
      const va = columna.valorOrden!(a)
      const vb = columna.valorOrden!(b)
      if (va < vb) return -1 * factor
      if (va > vb) return 1 * factor
      return 0
    })
  }, [filas, orden, columnas, ordenExterno])

  const totalPaginas = Math.max(1, Math.ceil(filasOrdenadas.length / pageSize))
  const paginaActual = Math.min(pagina, totalPaginas - 1)
  const filasPagina = filasOrdenadas.slice(paginaActual * pageSize, paginaActual * pageSize + pageSize)

  const idsSeleccionados = new Set(seleccion?.seleccionadas ?? [])
  const marcadas = filas.filter((fila) => idsSeleccionados.has(claveFila(fila))).length

  function alternarTodas() {
    if (!seleccion) return
    seleccion.onCambiar(marcadas === filas.length ? [] : filas.map(claveFila))
  }

  function alternarFila(fila: T) {
    if (!seleccion) return
    const clave = claveFila(fila)
    seleccion.onCambiar(idsSeleccionados.has(clave) ? seleccion.seleccionadas.filter((id) => id !== clave) : [...seleccion.seleccionadas, clave])
  }

  function casillaFila(fila: T) {
    return (
      <input
        type="checkbox"
        checked={idsSeleccionados.has(claveFila(fila))}
        onChange={() => alternarFila(fila)}
        onClick={(e) => e.stopPropagation()}
        aria-label={`Seleccionar ${seleccion!.etiquetaFila(fila)}`}
        className="h-4 w-4 accent-club"
      />
    )
  }

  function siguienteOrden(actual: DataTableOrden | null, columnaId: string): DataTableOrden | null {
    if (actual?.columnaId !== columnaId) return { columnaId, direccion: 'asc' }
    if (actual.direccion === 'asc') return { columnaId, direccion: 'desc' }
    return null
  }

  function alternarOrden(columnaId: string) {
    setPagina(0)
    if (ordenExterno) {
      ordenExterno.onCambiar(siguienteOrden(ordenExterno.orden, columnaId))
      return
    }
    setOrdenInterno((actual) => siguienteOrden(actual, columnaId))
  }

  if (filas.length === 0) {
    return <div className="rounded-lg border border-line bg-surface p-8 text-center">{estadoVacio}</div>
  }

  return (
    <div className="rounded-lg border border-line bg-surface">
      {/*
        Sin `renderMobile`, la tabla es la única adaptación móvil que hay
        (scroll horizontal) y debe seguir visible por debajo de `md` — solo
        se oculta ahí cuando SÍ hay tarjetas (`renderMobile`) que la
        sustituyan. Bug real detectado en la issue #263 (verificación visual
        de Temporadas): con `hidden md:block` incondicional, la pestaña
        "Historial" de FichaDeportista (issue #300, sin `renderMobile`) se
        queda sin nada que mostrar en móvil.
      */}
      <div className={renderMobile ? 'hidden overflow-x-auto md:block' : 'overflow-x-auto'}>
        <table className="w-full text-left text-sm font-body">
          <thead className="bg-marfil">
            <tr>
              {seleccion && (
                <th className="w-10 py-3 pl-4">
                  <CasillaSeleccionarTodas marcadas={marcadas} total={filas.length} onCambiar={alternarTodas} />
                </th>
              )}
              {columnas.map((columna) => (
                <th key={columna.id} className={`px-4 py-3 ${CLASE_CABECERA[cabecera]}`}>
                  {columna.ordenable ? (
                    <button
                      type="button"
                      onClick={() => alternarOrden(columna.id)}
                      className="flex items-center gap-1 hover:text-ink"
                    >
                      {columna.etiqueta}
                      {orden?.columnaId === columna.id ? (
                        orden.direccion === 'asc' ? <ChevronUp size={14} /> : <ChevronDown size={14} />
                      ) : (
                        <ChevronsUpDown size={14} className="text-line" />
                      )}
                    </button>
                  ) : (
                    columna.etiqueta
                  )}
                </th>
              ))}
              {accionesPorFila && <th className={`px-4 py-3 text-right ${CLASE_CABECERA[cabecera]}`}>Acciones</th>}
              {filaHref && <th className="px-2 py-3" aria-hidden="true" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {filasPagina.map((fila) => {
              const href = filaHref?.(fila)
              return (
                <tr
                  key={claveFila(fila)}
                  onClick={href ? () => router.push(href) : alPulsarFila ? () => alPulsarFila(fila) : undefined}
                  className={`h-[52px] hover:bg-marfil/50 ${href || alPulsarFila ? 'cursor-pointer' : ''}`}
                >
                  {seleccion && (
                    <td className="w-10 py-2 pl-4 align-middle" onClick={(e) => e.stopPropagation()}>
                      {casillaFila(fila)}
                    </td>
                  )}
                  {columnas.map((columna) => (
                    <td key={columna.id} className="px-4 py-2 align-middle text-ink">
                      {columna.render(fila)}
                    </td>
                  ))}
                  {accionesPorFila && (
                    <td className="px-4 py-2 align-middle" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-2">{accionesPorFila(fila)}</div>
                    </td>
                  )}
                  {filaHref && (
                    <td className="px-2 py-2 align-middle">
                      {href && <ChevronRightIcon size={18} className="text-club" aria-hidden="true" />}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {renderMobile && (
        <div className="flex flex-col gap-3 p-3 md:hidden">
          {seleccion && (
            <label className="flex items-center gap-2 text-sm font-body text-ink">
              <CasillaSeleccionarTodas marcadas={marcadas} total={filas.length} onCambiar={alternarTodas} />
              Seleccionar todas
            </label>
          )}
          {filasPagina.map((fila) =>
            seleccion ? (
              <div key={claveFila(fila)} className="flex items-start gap-3">
                <div className="pt-4">{casillaFila(fila)}</div>
                <div className="min-w-0 flex-1">{renderMobile(fila)}</div>
              </div>
            ) : (
              <div key={claveFila(fila)}>{renderMobile(fila)}</div>
            )
          )}
        </div>
      )}

      {(totalPaginas > 1 || unidades) && (
        <div className="flex items-center justify-between border-t border-line px-4 py-3">
          <p className="text-sm font-body text-text-secondary">
            {unidades
              ? `Mostrando ${paginaActual * pageSize + 1} - ${paginaActual * pageSize + filasPagina.length} de ${filasOrdenadas.length} ${unidades}`
              : `Página ${paginaActual + 1} de ${totalPaginas}`}
          </p>
          {totalPaginas > 1 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPagina((p) => Math.max(0, p - 1))}
              disabled={paginaActual === 0}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink disabled:opacity-40"
              aria-label="Página anterior"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => setPagina((p) => Math.min(totalPaginas - 1, p + 1))}
              disabled={paginaActual >= totalPaginas - 1}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink disabled:opacity-40"
              aria-label="Página siguiente"
            >
              <ChevronRightIcon size={16} />
            </button>
          </div>
          )}
        </div>
      )}
    </div>
  )
}

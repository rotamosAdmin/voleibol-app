'use client'

import { useEffect, useRef, useState } from 'react'
import { BarChart3, ChevronRight, Shield } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import type { ClasificacionDeEquipo, FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import type { ResultadosDeEquipo } from '@/lib/competiciones/obtenerResultados'
import DetalleClasificacionModal from './DetalleClasificacionModal'
import { urlEscudo } from '@/lib/competiciones/urlEscudo'

/** Respaldo antes de medir el contenedor (issue #516) — mismo valor que el límite fijo previo. */
const FILAS_VISIBLES_INICIAL = 5

// Altura real de cada fila de `TablaClasificacionCompacta` (issue #516):
// cabecera `text-xs`/`py-1.5` (16px de line-height + 12px de padding) y fila
// de datos `text-sm`/`py-2` (20px de line-height + 16px de padding) — mismo
// criterio de constantes estimadas por CSS que `AVATAR_ALTO_PX` de
// `MiEquipoCard` o `ALTURA_FILA_PX` de `CalendarioPartidosCard`, no medidas
// en el navegador.
const ALTURA_CABECERA_TABLA_PX = 28
const ALTURA_FILA_TABLA_PX = 36

type ClasificacionCardProps = {
  clasificaciones: ClasificacionDeEquipo[]
  /** Issue #467: partidos jugados por competición, para la pestaña "Resultados" del modal de detalle. */
  resultados: ResultadosDeEquipo[]
}

/**
 * Tarjeta "Clasificación" del Dashboard del Jugador — componente
 * contractual, ver mockup `public/components/clasificacion.png` (issue
 * #442, épica #430). A diferencia de `MiEquipoCard`/`ProximoPartidoCard`,
 * solo "Ver completa" abre `DetalleClasificacionModal` (así lo pide la
 * propia issue): el resto de la tarjeta no es interactivo.
 *
 * Sin conectividad con el organizador de la competición (`clasificaciones`
 * vacío — ningún equipo del deportista tiene una competición enlazada, o
 * ninguna tiene clasificación sincronizada todavía) se muestra el
 * `EmptyState` "Clasificación no disponible" que pide la issue, en vez de
 * la tarjeta.
 *
 * Con más de una clasificación disponible (varios equipos del deportista,
 * o un equipo en varias competiciones) la tarjeta muestra siempre la
 * primera (mismo criterio de "primero de la lista" que `MiEquipoCard`);
 * elegir entre todas es cosa del modal de detalle (issue #442, decisión
 * explícita del usuario: la propia tarjeta del mockup no tiene desplegable,
 * el desplegable "Cadete · Grupo A" solo aparece en `detalleClasificacion.png`).
 *
 * Reutiliza `obtenerClasificaciones` (issue #363) tal cual — sin lib nueva.
 *
 * Escudo por equipo (issue #477, corrige la #442): cada fila pinta el
 * escudo real vía el proxy `/api/escudos/[proveedor]/[clubIdExterno]`
 * (issue #460, generalizada a más de un proveedor en la #505) cuando el
 * proveedor da id de club y su propio código (`FilaClasificacion.clubIdExterno`/
 * `proveedorCode`, FMVBAdapter/RFEVBAdapter); si falta alguno, o la imagen
 * falla al cargar, se mantiene el icono `Shield` neutro — mismo patrón que
 * `DetalleProximoPartidoModal`.
 *
 * Issue #516: el recorte a los 5 primeros ya no es un límite fijo. Desde
 * que la fila "Mi equipo"/Clasificación sincroniza su alto con la columna
 * derecha (`DeportistaGridPrincipal`, issue #510), la tarjeta dispone de más
 * alto del que necesitaba antes y quedaba espacio en blanco bajo la tabla
 * — mismo problema, mismo `ResizeObserver` sobre el contenedor ya resuelto
 * en `MiEquipoCard` (issue #504): `contenidoRef` mide el alto disponible
 * bajo la cabecera de la tarjeta y de ahí se calcula cuántas filas
 * (`ALTURA_CABECERA_TABLA_PX`/`ALTURA_FILA_TABLA_PX`) caben.
 * `FILAS_VISIBLES_INICIAL` es el respaldo mientras no se ha medido todavía.
 */
export default function ClasificacionCard({ clasificaciones, resultados }: ClasificacionCardProps) {
  const [detalleAbierto, setDetalleAbierto] = useState(false)
  const contenidoRef = useRef<HTMLDivElement>(null)
  const [maxFilas, setMaxFilas] = useState(FILAS_VISIBLES_INICIAL)
  const principal = clasificaciones[0] ?? null

  useEffect(() => {
    const el = contenidoRef.current
    if (!el) return

    function recalcular() {
      if (!el) return
      const disponible = el.clientHeight - ALTURA_CABECERA_TABLA_PX
      setMaxFilas(Math.max(1, Math.floor(disponible / ALTURA_FILA_TABLA_PX)))
    }

    recalcular()
    const ro = new ResizeObserver(recalcular)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <>
      <div className="flex h-full flex-col rounded-lg border border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-club/10 text-club" aria-hidden="true">
              <BarChart3 size={20} strokeWidth={1.75} />
            </span>
            <h3 className="truncate font-body text-base font-bold text-ink">Clasificación</h3>
          </div>
          {principal && (
            <button
              type="button"
              onClick={() => setDetalleAbierto(true)}
              className="flex shrink-0 items-center gap-1 font-body text-sm font-medium text-club"
            >
              Ver completa
              <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>

        {principal ? (
          <>
            <p className="mt-4 font-body text-sm text-text-secondary">{principal.competicionEtiqueta}</p>
            <div ref={contenidoRef} className="mt-2 min-h-0 flex-1">
              <TablaClasificacionCompacta
                filas={filasDestacadas(principal.filas, principal.equipoId, maxFilas)}
                equipoPropioId={principal.equipoId}
              />
            </div>
          </>
        ) : (
          <div className="mt-4">
            <EmptyState
              compacta
              icono={<BarChart3 size={32} className="text-club" aria-hidden="true" />}
              titulo="Clasificación no disponible"
              descripcion="Esta sección solo está disponible cuando hay conectividad con el organizador de la competición."
            />
          </div>
        )}
      </div>

      {detalleAbierto && principal && (
        <DetalleClasificacionModal
          clasificaciones={clasificaciones}
          resultados={resultados}
          competicionInicialId={principal.competicionId}
          onCerrar={() => setDetalleAbierto(false)}
        />
      )}
    </>
  )
}

/** Top `limite` por posición (issue #516, antes fijo a 5); si el equipo propio queda fuera, se añade al final. Reutilizada por `ClasificacionEntrenador` (issue #531). */
export function filasDestacadas(filas: FilaClasificacion[], equipoPropioId: string, limite: number): FilaClasificacion[] {
  const top = filas.slice(0, limite)
  if (top.some((f) => f.equipoId === equipoPropioId)) return top

  const propia = filas.find((f) => f.equipoId === equipoPropioId)
  return propia ? [...top, propia] : top
}

/**
 * Tabla compacta Pos/Equipo/Pts/PJ/PG/PP — mockups `clasificacion.png`/
 * `detalleClasificacion.png` (issue #442) más las columnas PG/PP que
 * añadió la #518 (ningún mockup las incluye, ampliación deliberada a
 * petición del usuario). Distinta de
 * `components/competiciones/TablaClasificacion.tsx` (issue #363, sobre
 * `DataTable`, con las mismas columnas PJ/PG/PP pero cabecera marfil):
 * ningún mockup de esta issue reproduce ese estilo de tabla administrativa,
 * así que se construye a mano, mismo criterio que
 * `MiEquipoCard`/`DetalleMiEquipoModal` con sus propias listas. Reutilizada
 * tal cual por `DetalleClasificacionModal` (lista completa, sin recorte de
 * filas).
 */
export function TablaClasificacionCompacta({ filas, equipoPropioId }: { filas: FilaClasificacion[]; equipoPropioId: string }) {
  if (filas.length === 0) {
    return <p className="font-body text-sm text-text-secondary">Sin clasificación.</p>
  }

  return (
    // table-fixed: con ancho automático, `truncate` no recorta y un nombre
    // largo ensancha la columna Equipo hasta desbordar la tarjeta en móvil
    // (detectado al montar el dashboard de Entrenador, issue #525).
    <table className="w-full table-fixed text-left font-body text-sm">
      <thead>
        <tr className="font-body text-xs text-text-secondary">
          <th className="w-8 py-1.5 font-normal">Pos</th>
          <th className="py-1.5 font-normal">Equipo</th>
          <th className="w-10 py-1.5 text-right font-normal">Pts</th>
          <th className="w-10 py-1.5 text-right font-normal">PJ</th>
          <th className="w-10 py-1.5 text-right font-normal">PG</th>
          <th className="w-10 py-1.5 text-right font-normal">PP</th>
        </tr>
      </thead>
      <tbody>
        {filas.map((fila, indice) => {
          const esPropio = fila.equipoId === equipoPropioId
          const claseTexto = esPropio ? 'font-bold text-club' : 'text-ink'
          return (
            <tr key={`${fila.equipoNombre}-${indice}`} className={esPropio ? 'bg-club/10' : ''}>
              <td className={`rounded-l-lg py-2 pl-2 ${claseTexto}`}>{fila.posicion ?? '—'}</td>
              <td className={`py-2 ${claseTexto}`}>
                <span className="flex min-w-0 items-center gap-2">
                  <EscudoEquipo clubIdExterno={fila.clubIdExterno} proveedorCode={fila.proveedorCode} />
                  <span className="truncate">{fila.equipoNombre}</span>
                </span>
              </td>
              <td className={`py-2 text-right ${claseTexto}`}>{fila.puntos ?? '—'}</td>
              <td className={`py-2 text-right ${esPropio ? claseTexto : 'text-text-secondary'}`}>
                {fila.partidosJugados ?? '—'}
              </td>
              <td className={`py-2 text-right ${esPropio ? claseTexto : 'text-text-secondary'}`}>
                {fila.partidosGanados ?? '—'}
              </td>
              <td className={`rounded-r-lg py-2 pr-2 text-right ${esPropio ? claseTexto : 'text-text-secondary'}`}>
                {fila.partidosPerdidos ?? '—'}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/**
 * Escudo de una fila de clasificación (issue #477) — mismo patrón que los
 * escudos de `DetalleProximoPartidoModal` (issue #460): proxy
 * `/api/escudos/[proveedor]/[clubIdExterno]` (issue #505) con fallback a un
 * icono `Shield` neutro cuando falta el id de club o el proveedor
 * (ManualAdapter/CSVAdapter) o la imagen falla.
 *
 * Feature #704: exportado para las filas de partido del módulo Partidos
 * (`FilaPartidoModulo`), con `grande` (28 px, como el mockup) en vez de 20.
 */
export function EscudoEquipo({
  clubIdExterno,
  proveedorCode,
  grande = false,
}: {
  clubIdExterno: string | null
  proveedorCode: string | null
  grande?: boolean
}) {
  const [fallo, setFallo] = useState(false)
  const caja = grande ? 'h-7 w-7' : 'h-5 w-5'

  if (!clubIdExterno || !proveedorCode || fallo) {
    return (
      <span className={`flex ${caja} shrink-0 items-center justify-center text-text-secondary`} aria-hidden="true">
        <Shield size={grande ? 22 : 16} strokeWidth={1.75} />
      </span>
    )
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- escudo de /api/escudos o de la web pública estática (output: "export"), sin optimizador de next/image
    <img
      src={urlEscudo(proveedorCode, clubIdExterno)}
      alt=""
      className={`${caja} shrink-0 rounded object-contain`}
      onError={() => setFallo(true)}
    />
  )
}

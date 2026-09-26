'use client'

import { useState } from 'react'
import { BarChart3, ChevronRight, Shield } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import type { ClasificacionDeEquipo, FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import type { ResultadosDeEquipo } from '@/lib/competiciones/obtenerResultados'
import DetalleClasificacionModal from './DetalleClasificacionModal'

const FILAS_VISIBLES_CARD = 5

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
 * escudo real vía el proxy `/api/escudos/[clubIdExterno]` (issue #460)
 * cuando el proveedor da id de club (`FilaClasificacion.clubIdExterno`,
 * FMVBAdapter); si no hay id, o la imagen falla al cargar, se mantiene el
 * icono `Shield` neutro — mismo patrón que `DetalleProximoPartidoModal`.
 */
export default function ClasificacionCard({ clasificaciones, resultados }: ClasificacionCardProps) {
  const [detalleAbierto, setDetalleAbierto] = useState(false)
  const principal = clasificaciones[0] ?? null

  return (
    <>
      <div className="rounded-lg border border-line bg-surface p-4">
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
            <div className="mt-2">
              <TablaClasificacionCompacta
                filas={filasDestacadas(principal.filas, principal.equipoId)}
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

/** Top 5 por posición; si el equipo propio queda fuera, se añade al final. */
function filasDestacadas(filas: FilaClasificacion[], equipoPropioId: string): FilaClasificacion[] {
  const top = filas.slice(0, FILAS_VISIBLES_CARD)
  if (top.some((f) => f.equipoId === equipoPropioId)) return top

  const propia = filas.find((f) => f.equipoId === equipoPropioId)
  return propia ? [...top, propia] : top
}

/**
 * Tabla compacta Pos/Equipo/Pts/PJ — mockups `clasificacion.png`/
 * `detalleClasificacion.png` (issue #442). Distinta de
 * `components/competiciones/TablaClasificacion.tsx` (issue #363, sobre
 * `DataTable`, con columnas PJ/PG/PP y cabecera marfil): ningún mockup de
 * esta issue reproduce ese estilo de tabla administrativa, así que se
 * construye a mano, mismo criterio que `MiEquipoCard`/`DetalleMiEquipoModal`
 * con sus propias listas. Reutilizada tal cual por
 * `DetalleClasificacionModal` (lista completa, sin recorte de 5).
 */
export function TablaClasificacionCompacta({ filas, equipoPropioId }: { filas: FilaClasificacion[]; equipoPropioId: string }) {
  if (filas.length === 0) {
    return <p className="font-body text-sm text-text-secondary">Sin clasificación.</p>
  }

  return (
    <table className="w-full text-left font-body text-sm">
      <thead>
        <tr className="font-body text-xs text-text-secondary">
          <th className="w-8 py-1.5 font-normal">Pos</th>
          <th className="py-1.5 font-normal">Equipo</th>
          <th className="py-1.5 text-right font-normal">Pts</th>
          <th className="w-10 py-1.5 text-right font-normal">PJ</th>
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
                  <EscudoEquipo clubIdExterno={fila.clubIdExterno} />
                  <span className="truncate">{fila.equipoNombre}</span>
                </span>
              </td>
              <td className={`py-2 text-right ${claseTexto}`}>{fila.puntos ?? '—'}</td>
              <td className={`rounded-r-lg py-2 pr-2 text-right ${esPropio ? claseTexto : 'text-text-secondary'}`}>
                {fila.partidosJugados ?? '—'}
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
 * `/api/escudos/[clubIdExterno]` con fallback a un icono `Shield` neutro
 * cuando no hay id de club (ManualAdapter/CSVAdapter) o la imagen falla.
 */
function EscudoEquipo({ clubIdExterno }: { clubIdExterno: string | null }) {
  const [fallo, setFallo] = useState(false)

  if (!clubIdExterno || fallo) {
    return (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center text-text-secondary" aria-hidden="true">
        <Shield size={16} strokeWidth={1.75} />
      </span>
    )
  }

  return (
    <img
      src={`/api/escudos/${clubIdExterno}`}
      alt=""
      className="h-5 w-5 shrink-0 rounded object-contain"
      onError={() => setFallo(true)}
    />
  )
}

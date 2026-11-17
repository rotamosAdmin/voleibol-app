'use client'

import { Fragment, useEffect, useRef, useState } from 'react'
import { BarChart3, ChevronRight, Info, Shield, Trophy } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import Modal from '@/components/ui/Modal'
import TextoRecortado from '@/components/ui/TextoRecortado'
import type { ClasificacionDeEquipo, FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import type { ResultadosDeEquipo } from '@/lib/competiciones/obtenerResultados'
import DetalleClasificacionModal from './DetalleClasificacionModal'
import { urlEscudo } from '@/lib/competiciones/urlEscudo'
import { proveedorUsaEscudoDelClub } from '@/lib/competiciones/escudoDelClubPropio'
import { useEscudoClub } from '@/components/ProveedorEscudoClub'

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
 * contractual, ver mockup `docs/mockups/components/clasificacion.png` (issue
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
 * Columnas numéricas de la clasificación (feature #742): rótulo, significado
 * (leyenda) y valor de cada una, en el orden de la vista expandida. La
 * compacta solo usa `COLUMNAS_COMPACTA`. Un valor ausente (`undefined`: un
 * `datos.json` de la web pública anterior a la #742) se pinta como «—».
 */
type ColumnaClasificacion = {
  id: string
  rotulo: string
  significado: string
  valor: (fila: FilaClasificacion) => number | null | undefined
  /** Puntos a favor/en contra llegan a 4 cifras: más ancho que el resto (`w-10`). */
  ancho?: string
}

export const COLUMNAS_CLASIFICACION: ColumnaClasificacion[] = [
  { id: 'pts', rotulo: 'Pts', significado: 'Puntos en la clasificación', valor: (f) => f.puntos },
  { id: 'pj', rotulo: 'PJ', significado: 'Partidos jugados', valor: (f) => f.partidosJugados },
  { id: 'pg', rotulo: 'PG', significado: 'Partidos ganados', valor: (f) => f.partidosGanados },
  { id: 'g3', rotulo: 'G3', significado: 'Ganados 3-0 o 3-1 (3 puntos)', valor: (f) => f.partidosGanados3 },
  { id: 'g2', rotulo: 'G2', significado: 'Ganados 3-2 (2 puntos)', valor: (f) => f.partidosGanados2 },
  { id: 'pp', rotulo: 'PP', significado: 'Partidos perdidos', valor: (f) => f.partidosPerdidos },
  { id: 'p1', rotulo: 'P1', significado: 'Perdidos 2-3 (1 punto)', valor: (f) => f.partidosPerdidos1 },
  { id: 'p0', rotulo: 'P0', significado: 'Perdidos 0-3 o 1-3 (0 puntos)', valor: (f) => f.partidosPerdidos0 },
  { id: 'sf', rotulo: 'SF', significado: 'Sets a favor', valor: (f) => f.setsFavor },
  { id: 'sc', rotulo: 'SC', significado: 'Sets en contra', valor: (f) => f.setsContra },
  { id: 'pf', rotulo: 'PF', significado: 'Puntos a favor (suma de todos los sets)', valor: (f) => f.puntosFavor, ancho: 'w-12' },
  { id: 'pc', rotulo: 'PC', significado: 'Puntos en contra (suma de todos los sets)', valor: (f) => f.puntosContra, ancho: 'w-12' },
]

const IDS_COMPACTA = ['pts', 'pj', 'pg', 'pp']
const COLUMNAS_COMPACTA = COLUMNAS_CLASIFICACION.filter((c) => IDS_COMPACTA.includes(c.id))

/**
 * Tabla compacta Pos/Equipo/Pts/PJ/PG/PP — mockups `clasificacion.png`/
 * `detalleClasificacion.png` (issue #442) más las columnas PG/PP que
 * añadió la #518 (ningún mockup las incluye, ampliación deliberada a
 * petición del usuario). Construida a mano, no sobre `DataTable`: ningún
 * mockup de esta issue reproduce ese estilo de tabla administrativa, mismo
 * criterio que `MiEquipoCard`/`DetalleMiEquipoModal` con sus propias
 * listas.
 *
 * `expandida` (feature #742): todas las columnas de `COLUMNAS_CLASIFICACION`
 * y, debajo, el enlace «Leyenda». Donde no caben, la tabla hace scroll
 * horizontal y Pos y Equipo quedan fijos a la izquierda (`sticky`, con
 * fondo opaco para que los números pasen por debajo). Se usa donde hay
 * sitio (pestaña Clasificación, web pública, «Ver completa», detalle de
 * competición, Familia); las tarjetas de los dashboards y la columna
 * derecha de Partidos siguen compactas.
 *
 * Feature #799: asterisco tras el nombre de los equipos a los que les falta
 * sumar un resultado manual (`faltaResultadoManual`) y la nota debajo.
 */
export function TablaClasificacionCompacta({
  filas,
  equipoPropioId,
  expandida = false,
  significados,
}: {
  filas: FilaClasificacion[]
  equipoPropioId: string
  expandida?: boolean
  /** Feature #832: significado de las columnas (por id) que sustituye al de las federaciones, p. ej. los marcadores de la liga del club. */
  significados?: Record<string, string>
}) {
  if (filas.length === 0) {
    return <EmptyState sinMarco compacta icono={<Trophy size={32} className="text-club" aria-hidden="true" />} titulo="Sin clasificación" descripcion="Todavía no hay clasificación para esta competición." />
  }

  const columnas = (expandida ? COLUMNAS_CLASIFICACION : COLUMNAS_COMPACTA).map((c) =>
    significados?.[c.id] ? { ...c, significado: significados[c.id] } : c
  )
  // Fijas en la expandida: fondo de la tarjeta (y el tinte del equipo propio
  // como degradado encima, porque `bg-club/10` es translúcido).
  const fija = expandida ? 'sticky z-10 bg-surface' : ''

  const tabla = (
    // table-fixed: con ancho automático, `truncate` no recorta y un nombre
    // largo ensancha la columna Equipo hasta desbordar la tarjeta en móvil
    // (detectado al montar el dashboard de Entrenador, issue #525). En la
    // expandida, el ancho mínimo deja a Equipo 9rem (12rem desde `md`).
    <table className={`w-full table-fixed text-left font-body text-sm ${expandida ? 'min-w-[42rem] md:min-w-[45rem]' : ''}`}>
      <thead>
        <tr className="font-body text-xs text-text-secondary">
          <th className={`left-0 w-8 py-1.5 font-normal ${fija}`}>Pos</th>
          <th className={`left-8 py-1.5 font-normal ${fija}`}>Equipo</th>
          {columnas.map((c) => (
            <th key={c.id} className={`${c.ancho ?? 'w-10'} py-1.5 text-right font-normal`}>
              <abbr title={c.significado} className="no-underline">
                {c.rotulo}
              </abbr>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {filas.map((fila, indice) => {
          const esPropio = fila.equipoId === equipoPropioId
          const claseTexto = esPropio ? 'font-bold text-club' : 'text-ink'
          const fijaFila = expandida && esPropio ? `${fija} bg-linear-to-r from-club/10 to-club/10` : fija
          return (
            <tr key={`${fila.equipoNombre}-${indice}`} className={esPropio ? 'bg-club/10' : ''}>
              <td className={`left-0 rounded-l-lg py-2 pl-2 ${claseTexto} ${fijaFila}`}>{fila.posicion ?? '—'}</td>
              <td className={`left-8 py-2 ${expandida ? 'pr-2' : ''} ${claseTexto} ${fijaFila}`}>
                <span className="flex min-w-0 items-center gap-2">
                  <EscudoEquipo clubIdExterno={fila.clubIdExterno} proveedorCode={fila.proveedorCode} propio={esPropio} />
                  {/* Feature #797: nombre completo en un popover cuando no cabe. */}
                  <TextoRecortado texto={fila.equipoNombre} />
                  {/* Feature #799: le falta sumar un resultado manual. */}
                  {fila.faltaResultadoManual && (
                    <span className="-ml-1.5 shrink-0" aria-label="falta sumar un resultado manual" title={NOTA_RESULTADO_MANUAL}>
                      *
                    </span>
                  )}
                </span>
              </td>
              {columnas.map((c, i) => (
                <td
                  key={c.id}
                  className={`py-2 text-right ${c.id === 'pts' || esPropio ? claseTexto : 'text-text-secondary'} ${
                    i === columnas.length - 1 ? 'rounded-r-lg pr-2' : ''
                  }`}
                >
                  {c.valor(fila) ?? '—'}
                </td>
              ))}
            </tr>
          )
        })}
      </tbody>
    </table>
  )

  const nota = filas.some((f) => f.faltaResultadoManual) && (
    <p className="font-body text-xs text-text-secondary">* {NOTA_RESULTADO_MANUAL}</p>
  )

  if (!expandida) {
    return nota ? (
      <div className="flex flex-col gap-2">
        {tabla}
        {nota}
      </div>
    ) : (
      tabla
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto">{tabla}</div>
      {nota}
      <LeyendaClasificacion columnas={columnas} />
    </div>
  )
}

/** Feature #799: nota bajo la clasificación cuando alguna fila lleva asterisco. */
export const NOTA_RESULTADO_MANUAL = 'Falta sumar al menos un resultado añadido manualmente.'

/** Enlace «Leyenda» de la clasificación expandida (feature #742): abre un `Modal` con cada abreviatura y su significado. */
function LeyendaClasificacion({ columnas }: { columnas: ColumnaClasificacion[] }) {
  const [abierta, setAbierta] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierta(true)}
        className="flex items-center gap-1 self-start font-body text-xs font-medium text-club hover:underline"
      >
        <Info size={14} strokeWidth={1.75} aria-hidden="true" />
        Leyenda
      </button>
      {abierta && (
        <Modal titulo="Leyenda" onCerrar={() => setAbierta(false)} conCerrar>
          <dl className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-3 gap-y-2 font-body text-sm">
            <dt className="font-bold text-ink">Pos</dt>
            <dd className="text-text-secondary">Posición en la clasificación</dd>
            {columnas.map((c) => (
              <Fragment key={c.id}>
                <dt className="font-bold text-ink">{c.rotulo}</dt>
                <dd className="text-text-secondary">{c.significado}</dd>
              </Fragment>
            ))}
          </dl>
        </Modal>
      )}
    </>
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
 *
 * Feature #1090: `propio` (nuestro equipo) en una competición cuyo organizador
 * no trae escudos (ADS, `proveedorUsaEscudoDelClub`) lleva el escudo del club
 * (`useEscudoClub()`); el rival y cualquier otro caso, el de siempre.
 */
export function EscudoEquipo({
  clubIdExterno,
  proveedorCode,
  grande = false,
  propio = false,
}: {
  clubIdExterno: string | null
  proveedorCode: string | null
  grande?: boolean
  propio?: boolean
}) {
  const [fallo, setFallo] = useState(false)
  const escudoClub = useEscudoClub()
  const caja = grande ? 'h-7 w-7' : 'h-5 w-5'
  const src =
    clubIdExterno && proveedorCode ? urlEscudo(proveedorCode, clubIdExterno) : propio && proveedorUsaEscudoDelClub(proveedorCode) ? escudoClub : null

  if (!src || fallo) {
    return (
      <span className={`flex ${caja} shrink-0 items-center justify-center text-text-secondary`} aria-hidden="true">
        <Shield size={grande ? 22 : 16} strokeWidth={1.75} />
      </span>
    )
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- escudo de /api/escudos o de la web pública estática (output: "export"), sin optimizador de next/image
    <img
      src={src}
      alt=""
      className={`${caja} shrink-0 rounded object-contain`}
      onError={() => setFallo(true)}
    />
  )
}

'use client'

import { ReactNode, useState } from 'react'
import { Zap, User, MapPin, ChevronRight } from 'lucide-react'
import VolleyballIcon from './VolleyballIcon'

type TrainingCardProps = {
  /** Hora de inicio, p. ej. "17:30" — la posición vertical en el cuadrante (WeekGridDesktop/WeekGridMobile) ya indica la franja. */
  horaInicio: string
  /** Rango completo "desde–hasta", p. ej. "17:30–19:00". En `disposicion="cuadrante"` solo se usa en el popover; en `"lista"` la hora de fin se extrae de aquí para la columna izquierda. */
  horaRango: string
  equipoNombre: string
  equipoHref?: string
  /** Ver lib/clasificacionEquipos.ts#coloresTipoLiga — valor CSS de `color-mix()`, para `style`, no una clase. Ignorado en `disposicion="lista"` (fondo blanco fijo, ver más abajo). */
  colorFondo: string
  /** Clase `border-l-*` ya resuelta (color, no ancho — el ancho del borde lo decide `disposicion`). */
  colorBorde: string
  pabellonNombre?: string | null
  canchaNombre?: string | null
  entrenadorEtiqueta: string
  material?: string | null
  esPuntual?: boolean
  cancelada?: boolean
  motivoCancelacion?: string | null
  acciones?: ReactNode
  /**
   * Solo aplica a `disposicion="cuadrante"`: muestra `entrenadorEtiqueta`
   * siempre visible en la cara de la tarjeta (icono `User` + texto), no
   * solo dentro del popover — en Cuadrante el entrenador solo cabe ahí por
   * los carriles estrechos (issue #203). `disposicion="lista"` siempre
   * muestra el entrenador en la cara; esta prop no aplica ahí.
   */
  entrenadorVisible?: boolean
  /**
   * Slot opcional para badges secundarios (p. ej. "cedida"/"cubriendo"/
   * "como segundo entrenador" en Inicio del Entrenador, issue #204).
   */
  contenidoExtra?: ReactNode
  /**
   * `StatusBadge` opcional, siempre en la esquina superior derecha, junto
   * al icono de puntual en `disposicion="cuadrante"`. Un entrenamiento no
   * lo usa ahí (su estado no es información central en la vista semanal),
   * y un partido tampoco desde el bugfix #561 (antes sí, issue #348): en
   * columnas estrechas la etiqueta se salía de la tarjeta, y un partido en
   * el cuadrante ya tiene horario asignado — `cancelada` sigue cubriendo el
   * único estado que cambia su lectura.
   */
  estadoBadge?: ReactNode
  /**
   * `"cuadrante"` (por defecto): tarjeta compacta posicionada sobre el eje
   * horario de WeekGridDesktop/WeekGridMobile — fondo opaco por tipo de
   * liga, detalle completo en popover. `"lista"` (Inicio del Entrenador,
   * issue #204): fila horizontal de ancho completo para una lista vertical
   * de entrenamientos — sin eje horario ni carriles, así que no necesita
   * recortar texto ni ocultar el entrenador detrás de un popover. `"agenda"`
   * (bloque "Entrenamientos y partidos de hoy", issue #526): fila compacta
   * de una sola línea de alto para el nuevo dashboard de Entrenador —
   * mismo contrato de props que `"lista"`, solo con otra composición
   * interna (icono de balón, "Entrenamiento"/"Partido" en texto plano junto
   * al equipo — `tipoEtiqueta` —, y un botón "Abrir sesión" en vez del
   * equipo en mayúsculas a tamaño grande). Sigue siendo el mismo componente
   * — no una variante nueva — solo con otra disposición interna; ver
   * docs/DESIGN.md §7 "BloqueHoyEntrenador".
   */
  disposicion?: 'cuadrante' | 'lista' | 'agenda'
  /** Solo `disposicion="agenda"`: "Entrenamiento" o "Partido", junto al nombre del equipo. */
  tipoEtiqueta?: string
  /** Solo `disposicion="agenda"`: texto del botón de la derecha — "Abrir sesión" por defecto; "Ver" en un partido visitante (feature #599). */
  textoAccion?: string
  /** Solo `disposicion="agenda"`: sustituye la línea del lugar (feature #599: marcador de un partido visitante finalizado, `MarcadorPartido`). */
  sustitutoLugar?: ReactNode
}

/**
 * Tarjeta de un entrenamiento — ver docs/DESIGN.md §10.
 *
 * `disposicion="cuadrante"` (por defecto): posicionada por
 * WeekGridDesktop/WeekGridMobile sobre el eje horario real — ver
 * public/NuevoCuadrante.png: fondo opaco por tipo de liga (nunca
 * traslúcido: se vería la cuadrícula por detrás) con una franja lateral de
 * 4px más saturada del mismo color, esquinas poco redondeadas. Hora, equipo
 * y pabellón/pista siempre visibles — recortados con "…" si el carril es
 * muy estrecho (varios entrenamientos a la vez), nunca ocultos del todo: un
 * hueco visible en cuadrante debe significar que no hay entrenamiento, no
 * que la tarjeta se haya quedado en blanco. El detalle completo (horario,
 * equipo, pabellón/pista, entrenador, motivo de cancelación) aparece en un
 * popover al pasar el ratón o al pulsar/tocar (funciona igual en móvil,
 * donde no hay hover) — no solo el entrenador: cuando varias tarjetas
 * comparten franja horaria, es la única forma de leer el entrenamiento
 * entero. Un rayo relleno (`text-ink`, no un color de categoría: se
 * perdería sobre una tarjeta de su mismo color) junto a la hora marca los
 * entrenamientos puntuales — icono en vez de la palabra "Puntual", que con
 * la mayoría planificados dejaba de notarse (issue #203, comprobación
 * manual). El color de fondo identifica el tipo de liga — nunca la
 * categoría — con su leyenda en components/cuadrante/LeyendaTiposLiga.tsx.
 * Altura exacta a la franja horaria real (`h-full`, sin mínimo forzado: un
 * `min-height` por encima de la caja real se come el hueco con el
 * entrenamiento siguiente — ver la nota en docs/DESIGN.md §10), así que el
 * contenido va ajustado (`leading-tight`, `p-1.5`) para caber incluso en
 * franjas de 60 minutos.
 *
 * `disposicion="lista"`: fila de ancho completo, sin eje horario que
 * posicione la altura ni carriles que la compartan con una vecina — ver
 * docs/DESIGN.md §10 (issue #204). Fondo blanco, borde fino de 1px en los
 * cuatro lados y franja lateral de color de 6px (el color sigue siendo el
 * tipo de liga, `coloresTipoLiga().borde`, igual que en Cuadrante — no la
 * categoría del equipo). Columna izquierda de hora fija (inicio/fin en
 * vertical), columna derecha con equipo, pabellón/pista (`MapPin`) y
 * entrenador (`User`) siempre visibles — no hace falta popover porque, a
 * diferencia de Cuadrante, aquí nunca hay que recortar el contenido. El
 * icono de puntual y el motivo de cancelación (sin popover, se muestran en
 * la cara) van junto a `ChevronRight`, que indica que toda la fila es
 * pulsable — la navegación la resuelve quien use el componente (envolverlo
 * en `next/link`), no `TrainingCard`.
 *
 * `disposicion="agenda"`: fila compacta de una sola línea de alto para el
 * bloque "Entrenamientos y partidos de hoy" del nuevo dashboard de
 * Entrenador (issue #526, mockup `docs/mockups/components/staffHoy.png` y
 * `docs/mockups/Staff/VentanaEntrenador_Desktop.png`) — ver
 * docs/DESIGN.md §7 "BloqueHoyEntrenador". Mismo contrato de props que
 * `"lista"` (misma barra lateral por tipo de liga, mismo `entrenadorEtiqueta`
 * + `contenidoExtra` para las etiquetas de reasignación, mismo `acciones`
 * para la papelera de cancelar), solo con otra composición: icono
 * `VolleyballIcon` en vez de barra lateral gruesa como protagonista, nombre
 * de equipo a tamaño normal con `tipoEtiqueta` ("Entrenamiento"/"Partido")
 * en texto plano junto a él — no una pastilla de color, así lo muestra el
 * mockup — y un botón "Abrir sesión" a la derecha en vez de solo la flecha.
 */
export default function TrainingCard({
  horaInicio,
  horaRango,
  equipoNombre,
  equipoHref,
  colorFondo,
  colorBorde,
  pabellonNombre,
  canchaNombre,
  entrenadorEtiqueta,
  material,
  esPuntual,
  cancelada,
  motivoCancelacion,
  acciones,
  entrenadorVisible,
  contenidoExtra,
  estadoBadge,
  disposicion = 'cuadrante',
  tipoEtiqueta,
  textoAccion = 'Abrir sesión',
  sustitutoLugar,
}: TrainingCardProps) {
  const [abierta, setAbierta] = useState(false)
  const lugar = [pabellonNombre, canchaNombre].filter(Boolean).join(' · ')

  function alTeclado(e: React.KeyboardEvent) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setAbierta((v) => !v)
    }
  }

  const nombreEquipo = equipoHref ? (
    <a href={equipoHref} className="hover:underline" onClick={(e) => e.stopPropagation()}>
      {equipoNombre}
    </a>
  ) : (
    equipoNombre
  )

  if (disposicion === 'lista') {
    const horaFin = horaRango.split('–')[1] ?? ''

    return (
      <div
        className={`flex w-full items-start gap-3 rounded-lg border border-line border-l-[6px] ${colorBorde} bg-surface p-3 ${
          cancelada ? 'opacity-60' : ''
        }`}
      >
        <div className="flex w-[72px] shrink-0 flex-col gap-1 pt-0.5">
          <span className="font-body text-lg font-semibold leading-tight text-club">{horaInicio}</span>
          {horaFin && <span className="font-body text-lg font-semibold leading-tight text-club">{horaFin}</span>}
        </div>

        {/* Separador vertical sutil entre la columna de horas y el contenido — no es margen vacío, es una línea real. */}
        <span aria-hidden="true" className="h-14 w-px shrink-0 self-center bg-line" />

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className={`truncate font-display text-2xl font-bold uppercase leading-tight text-ink ${cancelada ? 'line-through' : ''}`}>
              {nombreEquipo}
            </p>
            {estadoBadge && <span className="shrink-0">{estadoBadge}</span>}
          </div>

          {lugar && (
            <p className="mt-1 flex items-center gap-1.5 truncate font-body text-xs text-text-secondary">
              <MapPin size={16} strokeWidth={2.5} className="shrink-0 text-ink" aria-hidden="true" />
              {lugar}
            </p>
          )}

          {cancelada && (
            <p className="mt-1 truncate font-body text-xs text-danger">
              Cancelado{motivoCancelacion ? ` — Motivo: ${motivoCancelacion}` : ''}
            </p>
          )}

          <div className="mt-1 flex items-center justify-between gap-2">
            <p className="flex min-w-0 items-center gap-1.5 truncate font-body text-xs text-text-secondary">
              <User size={16} strokeWidth={2.5} className="shrink-0 text-ink" aria-hidden="true" />
              {entrenadorEtiqueta}
            </p>
            <span className="flex shrink-0 items-center gap-2">
              {acciones}
              {esPuntual && (
                <span title="Puntual" aria-label="Puntual" className="shrink-0 text-club">
                  <Zap size={14} className="fill-current" aria-hidden="true" />
                </span>
              )}
              {/* Sin Link envolviendo la tarjeta (p. ej. canceladas, sin navegación a detalle) no prometas un destino que no existe. */}
              {!cancelada && <ChevronRight size={18} className="shrink-0 text-club" aria-hidden="true" />}
            </span>
          </div>

          {contenidoExtra && <div className="mt-1.5">{contenidoExtra}</div>}
        </div>
      </div>
    )
  }

  if (disposicion === 'agenda') {
    const horaFin = horaRango.split('–')[1] ?? ''

    return (
      <div
        className={`flex w-full items-center gap-3 rounded-lg border border-line border-l-[6px] ${colorBorde} bg-surface p-3 ${
          cancelada ? 'opacity-60' : ''
        }`}
      >
        <div className="flex w-14 shrink-0 flex-col gap-0.5">
          <span className="font-body text-sm font-semibold leading-tight text-club">{horaInicio}</span>
          {horaFin && <span className="font-body text-xs leading-tight text-text-secondary">{horaFin}</span>}
        </div>

        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-club/10 text-club"
        >
          <VolleyballIcon size={18} />
        </span>

        <div className="min-w-0 flex-1">
          <p className={`truncate font-body text-sm font-bold text-ink ${cancelada ? 'line-through' : ''}`}>
            {nombreEquipo}
            {tipoEtiqueta && <span className="font-normal text-text-secondary"> · {tipoEtiqueta}</span>}
          </p>

          {sustitutoLugar ??
            (lugar && (
              <p className="mt-0.5 flex items-center gap-1.5 truncate font-body text-xs text-text-secondary">
                <MapPin size={14} strokeWidth={2.5} className="shrink-0 text-ink" aria-hidden="true" />
                {lugar}
              </p>
            ))}

          {cancelada && (
            <p className="mt-0.5 truncate font-body text-xs text-danger">
              Cancelado{motivoCancelacion ? ` — Motivo: ${motivoCancelacion}` : ''}
            </p>
          )}

          <p className="mt-0.5 flex items-center gap-1.5 truncate font-body text-xs text-text-secondary">
            <User size={14} strokeWidth={2.5} className="shrink-0 text-ink" aria-hidden="true" />
            {entrenadorEtiqueta}
          </p>

          {contenidoExtra && <div className="mt-1">{contenidoExtra}</div>}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {estadoBadge}
          <span className="flex items-center gap-2">
            {acciones}
            {esPuntual && (
              <span title="Puntual" aria-label="Puntual" className="shrink-0 text-club">
                <Zap size={14} className="fill-current" aria-hidden="true" />
              </span>
            )}
            {!cancelada && (
              <span className="flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-1.5 font-body text-xs font-medium text-ink">
                {textoAccion}
                <ChevronRight size={16} className="shrink-0 text-club" aria-hidden="true" />
              </span>
            )}
          </span>
        </div>
      </div>
    )
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => setAbierta((v) => !v)}
      onKeyDown={alTeclado}
      aria-expanded={abierta}
      style={{ backgroundColor: colorFondo }}
      className={`group relative flex h-full w-full cursor-pointer flex-col rounded border border-line border-l-4 ${colorBorde} p-1.5 ${
        cancelada ? 'opacity-60' : ''
      }`}
    >
      <div className="flex items-baseline justify-between gap-1">
        <span className="shrink-0 font-body text-xs font-semibold leading-tight text-ink">{horaInicio}</span>
        <span className="flex shrink-0 items-center gap-1">
          {estadoBadge}
          {esPuntual && (
            <span title="Puntual" aria-label="Puntual" className="shrink-0 text-ink">
              <Zap size={14} className="fill-current" aria-hidden="true" />
            </span>
          )}
        </span>
      </div>

      <p className={`truncate font-body text-sm font-bold uppercase leading-tight text-ink ${cancelada ? 'line-through' : ''}`}>
        {nombreEquipo}
      </p>

      {lugar && <p className="truncate font-body text-xs leading-tight text-text-secondary">{lugar}</p>}

      {cancelada && <p className="truncate font-body text-xs leading-tight text-danger">Cancelado</p>}

      {entrenadorVisible && (
        <p className="mt-0.5 flex items-center gap-1 truncate font-body text-xs leading-tight text-text-secondary">
          <User size={12} className="shrink-0" aria-hidden="true" />
          {entrenadorEtiqueta}
        </p>
      )}

      {contenidoExtra && <div className="mt-1.5">{contenidoExtra}</div>}

      {acciones && (
        <div className="mt-auto" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          {acciones}
        </div>
      )}

      {/* Información completa del entrenamiento al pasar el ratón o al pulsar/tocar — ver docs/DESIGN.md §10. No solo el entrenador: cuando varias tarjetas comparten franja horaria, la cara de cada una puede quedar tan recortada que este popover es la única forma de leerlo entero. */}
      <div
        className={`pointer-events-none absolute left-0 top-full z-30 mt-1 w-max max-w-[14rem] rounded-lg border border-line bg-ink px-2 py-1.5 font-body text-xs text-white shadow-md ${
          abierta ? 'block' : 'hidden'
        } group-hover:block`}
      >
        <p className="font-semibold">{horaRango}</p>
        <p>{equipoNombre}{esPuntual ? ' · Puntual' : ''}</p>
        {lugar && <p className="text-white/80">{lugar}</p>}
        <p className="text-white/80">{entrenadorEtiqueta}</p>
        {material && <p className="text-white/80">{material}</p>}
        {cancelada && <p className="text-white/80">Cancelado{motivoCancelacion ? ` — Motivo: ${motivoCancelacion}` : ''}</p>}
      </div>
    </div>
  )
}

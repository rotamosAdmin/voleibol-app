'use client'

import { ReactNode } from 'react'
import { MapPin } from 'lucide-react'
import { CATEGORIAS, claseTipoLiga, etiquetaDe, etiquetaTipoPartido } from '@/lib/clasificacionEquipos'
import type { ProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import { enlaceMapsPartido } from '@/lib/partidos/lugarPartido'
import { TEXTO_FECHA_POR_CONFIRMAR } from '@/lib/partidos/fechaPorConfirmar'
import { esEquipoDescanso } from '@/lib/partidos/descanso'
import GuardarEnCalendario from '@/components/partidos/GuardarEnCalendario'
import { horaEnZona } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import { EncabezadoPartido, EscudosPartido, InformacionPartido } from './BloquesDetallePartido'

/** Datos que necesita la cabecera — subconjunto de `ProximoPartidoDeportista`, para que la página del entrenador (feature #587) la rellene sin datos de asistencia. */
export type PartidoCabeceraDetalle = Pick<
  ProximoPartidoDeportista,
  | 'id'
  | 'fechaHora'
  | 'fechaPorConfirmar'
  | 'equipoId'
  | 'equipoNombre'
  | 'rival'
  | 'esLocal'
  | 'pabellonNombre'
  | 'pabellonDireccion'
  | 'canchaNombre'
  | 'lugar'
  | 'direccion'
  | 'tipoLiga'
  | 'tipoCompeticion'
  | 'categoria'
  | 'competicionGrupo'
  | 'jornada'
  | 'origen'
  | 'clubIdExterno'
  | 'rivalClubIdExterno'
  | 'proveedorCode'
  | 'competicionId'
  | 'posicionPropia'
  | 'posicionRival'
>

type CabeceraDetallePartidoProps = {
  partido: PartidoCabeceraDetalle
  /** Feature #587: estado del partido (`StatusBadge`) bajo la pastilla de tipo — solo en la vista del entrenador; Deportista no lo muestra. */
  estadoBadge?: ReactNode
  /** Feature #587: oculta "Ver en Google Maps" (p. ej. partido cancelado en la vista del entrenador, mismo criterio que la issue #534). */
  sinComoLlegar?: boolean
  /** Feature #741: hueco a la derecha de la primera fila para la `X` de `Modal` (`conCerrar`). */
  huecoCerrar?: boolean
  /**
   * Feature #807: «Guardar en calendario» junto a «Ver en Google Maps». Lo
   * decide quien la monta (`puedeGuardarEnCalendario`: la cabecera no
   * conoce el estado del partido).
   */
  conCalendario?: boolean
  /** Feature #807: nombre del club para la descripción del evento de «Guardar en calendario». */
  nombreClub?: string
  /** Feature #1109: contenido entre los escudos y «Ver en Google Maps» (`AccionesMarcador`). */
  acciones?: ReactNode
}

/**
 * Parte común del detalle de un partido: fecha, equipos con escudos, "Ver
 * en Google Maps" e "Información del partido" — extraída tal cual de
 * `DetalleProximoPartidoModal` (mockup `detalleProximoPartido.png`, issue
 * #436) para que `/entrenador/partido/[id]` (feature #587) muestre el
 * partido con la misma composición que ve un deportista, sin "¿Asistirás?".
 * Ver en `DetalleProximoPartidoModal` el porqué del badge de tipo, los
 * escudos reales (issues #460/#505/#520) y la fila "Jornada" (issue #488).
 */
export default function CabeceraDetallePartido({ partido, estadoBadge, sinComoLlegar, huecoCerrar, conCalendario, nombreClub, acciones }: CabeceraDetallePartidoProps) {
  const zona = useZonaClub()
  const descansa = esEquipoDescanso(partido.rival)
  // Todo en la zona del club (nunca la zona horaria del navegador) — mismo
  // criterio que lib/resumen/obtenerProximosPartidos.ts: `fechaHora` es un
  // timestamptz real, a diferencia de la fecha-sin-hora que usa
  // DetalleProximoEntrenamientoModal (esa sí puede fijar mediodía local sin
  // riesgo de cruzar de día).
  //
  // Feature #689/#743: sin programar, la caja muestra la fecha de su jornada
  // y la hora es el texto "Fecha y hora por confirmar".
  const hora = partido.fechaPorConfirmar ? TEXTO_FECHA_POR_CONFIRMAR : horaEnZona(new Date(partido.fechaHora), zona)

  const enlaceMaps = sinComoLlegar ? null : enlaceMapsPartido(partido)
  const etiquetaTipo = etiquetaTipoPartido(partido)
  const categoria = [etiquetaDe(CATEGORIAS, partido.categoria), partido.competicionGrupo].filter(Boolean).join(' - ')

  const badgeTipo = (
    <span
      className={`max-w-[9rem] shrink-0 truncate rounded-full px-3 py-1 text-center font-body text-xs font-medium ${claseTipoLiga(partido.tipoLiga)}`}
    >
      {etiquetaTipo}
    </span>
  )

  return (
    <>
      <EncabezadoPartido
        partido={partido}
        hora={hora}
        huecoCerrar={huecoCerrar}
        insignias={
          estadoBadge ? (
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              {badgeTipo}
              {estadoBadge}
            </div>
          ) : (
            badgeTipo
          )
        }
      />

      <EscudosPartido
        partido={partido}
        centro={<span className="whitespace-nowrap font-body text-xs font-medium text-text-secondary">vs</span>}
      />

      {acciones}

      {(enlaceMaps || conCalendario) && !descansa && (
        // Feature #807: uno encima del otro (el detalle es un `Modal` estrecho: lado a lado, «Guardar en calendario» partía en dos líneas).
        <div className="mt-3 flex flex-col gap-2">
          {enlaceMaps && (
            <a
              href={enlaceMaps}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-11 items-center justify-center gap-1.5 rounded-lg bg-club font-body text-sm font-medium text-white transition-colors hover:bg-club/90"
            >
              <MapPin size={16} strokeWidth={1.75} aria-hidden="true" />
              Ver en Google Maps
            </a>
          )}
          {conCalendario && <GuardarEnCalendario partido={{ ...partido, nombreClub, competicion: [etiquetaTipo, categoria].filter(Boolean).join(' · ') }} />}
        </div>
      )}

      <hr className="my-4 border-line" />

      <InformacionPartido partido={partido} />
    </>
  )
}

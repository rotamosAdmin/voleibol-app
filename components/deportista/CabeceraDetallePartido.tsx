'use client'

import { ReactNode } from 'react'
import { Hash, Layers, MapPin, Shield, Tag, User } from 'lucide-react'
import { CATEGORIAS, claseTipoLiga, etiquetaDe, etiquetaTipoPartido } from '@/lib/clasificacionEquipos'
import type { ProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import { enlaceMapsPartido, textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { TEXTO_FECHA_POR_CONFIRMAR } from '@/lib/partidos/fechaPorConfirmar'
import { urlEscudo } from '@/lib/competiciones/urlEscudo'
import { esEquipoDescanso, textoContraRival } from '@/lib/partidos/descanso'
import EquipoDetallePartido from '@/components/partidos/EquipoDetallePartido'
import GuardarEnCalendario from '@/components/partidos/GuardarEnCalendario'

/** Datos que necesita la cabecera — subconjunto de `ProximoPartidoDeportista`, para que la página del entrenador (feature #587) la rellene sin datos de asistencia. */
export type PartidoCabeceraDetalle = Pick<
  ProximoPartidoDeportista,
  | 'id'
  | 'fechaHora'
  | 'fechaPorConfirmar'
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
export default function CabeceraDetallePartido({ partido, estadoBadge, sinComoLlegar, huecoCerrar, conCalendario, nombreClub }: CabeceraDetallePartidoProps) {
  const descansa = esEquipoDescanso(partido.rival)
  // Todo en Europe/Madrid (nunca la zona horaria del navegador) — mismo
  // criterio que lib/resumen/obtenerProximosPartidos.ts: `fechaHora` es un
  // timestamptz real, a diferencia de la fecha-sin-hora que usa
  // DetalleProximoEntrenamientoModal (esa sí puede fijar mediodía local sin
  // riesgo de cruzar de día).
  const fecha = new Date(partido.fechaHora)
  // Feature #689/#743: sin programar, la caja muestra la fecha de su jornada
  // y la hora es el texto "Fecha y hora por confirmar".
  const porConfirmar = !!partido.fechaPorConfirmar
  const hora = porConfirmar
    ? TEXTO_FECHA_POR_CONFIRMAR
    : fecha.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
  const diaSemana = fecha.toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'Europe/Madrid' }).slice(0, 3).toUpperCase()
  const dia = fecha.toLocaleDateString('es-ES', { day: '2-digit', timeZone: 'Europe/Madrid' })
  const mes = fecha.toLocaleDateString('es-ES', { month: 'short', timeZone: 'Europe/Madrid' }).slice(0, 3).toUpperCase()

  const lugar = textoLugarPartido(partido)
  const enlaceMaps = sinComoLlegar ? null : enlaceMapsPartido(partido)
  const etiquetaTipo = etiquetaTipoPartido(partido)
  const categoria = [etiquetaDe(CATEGORIAS, partido.categoria), partido.competicionGrupo].filter(Boolean).join(' - ')

  const esSincronizado = partido.origen === 'sincronizado' && !!partido.proveedorCode
  const escudoPropioSrc =
    esSincronizado && partido.clubIdExterno ? urlEscudo(partido.proveedorCode!, partido.clubIdExterno) : null
  const escudoRivalSrc =
    esSincronizado && partido.rivalClubIdExterno ? urlEscudo(partido.proveedorCode!, partido.rivalClubIdExterno) : null

  const badgeTipo = (
    <span
      className={`max-w-[9rem] shrink-0 truncate rounded-full px-3 py-1 text-center font-body text-xs font-medium ${claseTipoLiga(partido.tipoLiga)}`}
    >
      {etiquetaTipo}
    </span>
  )

  return (
    <>
      <div className={`flex items-start gap-3 ${huecoCerrar ? 'pr-8' : ''}`}>
        <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-lg border border-line bg-marfil py-2 font-body">
          <span className="text-[10px] font-semibold text-text-secondary">{diaSemana}</span>
          <span className="font-display text-xl font-bold text-ink">{dia}</span>
          <span className="text-[10px] font-semibold text-text-secondary">{mes}</span>
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="font-body text-base font-bold text-ink">
            {textoContraRival(partido.equipoNombre, partido.rival)}
          </h2>
          <p className="mt-0.5 truncate font-body text-sm text-text-secondary">
            {hora}
            {lugar ? ` · ${lugar}` : ''}
          </p>
        </div>

        {estadoBadge ? (
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            {badgeTipo}
            {estadoBadge}
          </div>
        ) : (
          badgeTipo
        )}
      </div>

      {/*
       * Issue #520 (mismo bug de `DetallePartidoJugadoModal`, misma
       * composición copiada): columnas de ancho libre + `items-center`
       * desalineaban los escudos cuando un nombre de equipo era más largo
       * que el otro (cada columna se centraba en su propia altura, no en la
       * fila). Columnas de ancho fijo + `items-start` los mantienen siempre
       * arriba, con el "vs" en su propia caja de la altura del escudo.
       */}
      <div className="mt-4 flex items-start justify-center gap-4 rounded-lg border border-line bg-marfil py-4">
        <EquipoDetallePartido nombre={partido.equipoNombre} escudoSrc={escudoPropioSrc} propio posicion={partido.posicionPropia} />
        {!descansa && (
          <>
          <div className="flex h-12 shrink-0 items-center">
            <span className="whitespace-nowrap font-body text-xs font-medium text-text-secondary">vs</span>
          </div>
          <EquipoDetallePartido
            nombre={partido.rival}
            escudoSrc={escudoRivalSrc}
            propio={false}
            posicion={partido.posicionRival}
            analisis={{
              partidoId: partido.id,
              competicionId: partido.competicionId,
              rivalClubIdExterno: partido.rivalClubIdExterno,
              proveedorCode: partido.proveedorCode,
              equipoNombre: partido.equipoNombre,
            }}
          />
          </>
        )}
      </div>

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

      <h3 className="font-body text-sm font-bold text-ink">Información del partido</h3>

      <dl className="mt-3 flex flex-col gap-3">
        <FilaInformacion icono={<Layers size={18} strokeWidth={1.75} />} etiqueta="Categoría" valor={categoria || '—'} />
        <FilaInformacion icono={<User size={18} strokeWidth={1.75} />} etiqueta="Equipo" valor={partido.equipoNombre} />
        {!descansa && <FilaInformacion icono={<Shield size={18} strokeWidth={1.75} />} etiqueta="Rival" valor={partido.rival} />}
        <FilaInformacion icono={<Tag size={18} strokeWidth={1.75} />} etiqueta="Tipo" valor={etiquetaTipo} />
        {partido.jornada && <FilaInformacion icono={<Hash size={18} strokeWidth={1.75} />} etiqueta="Jornada" valor={partido.jornada} />}
        {lugar && <FilaInformacion icono={<MapPin size={18} strokeWidth={1.75} />} etiqueta="Instalación" valor={lugar} />}
      </dl>
    </>
  )
}

function FilaInformacion({ icono, etiqueta, valor }: { icono: ReactNode; etiqueta: string; valor: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 shrink-0 text-text-secondary" aria-hidden="true">
        {icono}
      </span>
      <div>
        <dt className="font-body text-xs text-text-secondary">{etiqueta}</dt>
        <dd className="font-body text-sm font-medium text-ink">{valor}</dd>
      </div>
    </div>
  )
}

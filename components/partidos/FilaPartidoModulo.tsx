'use client'

import { ReactNode, useState } from 'react'
import { ChevronRight, Clock, MapPin } from 'lucide-react'
import StatusBadge from '@/components/ui/StatusBadge'
import { EscudoEquipo } from '@/components/deportista/ClasificacionCard'
import { ETIQUETA_ESTADO_PARTIDO, TONO_ESTADO_PARTIDO } from '@/lib/estadosPartido'
import { formatearDetalleSets } from '@/lib/formatearDetalleSets'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { TEXTO_FECHA_POR_CONFIRMAR } from '@/lib/partidos/fechaPorConfirmar'
import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import { esEquipoDescanso, TEXTO_DESCANSA_JORNADA } from '@/lib/partidos/descanso'
import { textoPosicion } from '@/lib/partidos/posicionEquipo'
import { claseResultado, ETIQUETA_RESULTADO_PROVISIONAL, partidoJugado } from '@/lib/partidos/resultadoProvisional'
import { ETIQUETA_RESULTADO_MANUAL } from '@/lib/partidos/resultadoManual'
import EnlaceActa from './EnlaceActa'
import EnlaceResultadosJornada from './EnlaceResultadosJornada'
import AnalisisRivalModal from './AnalisisRivalModal'
import ModalEquipo, { useEquipoPulsable } from '@/components/equipos/ModalEquipo'
import { useCargarAnalisisRival } from './ProveedorAnalisisRival'
import { horaEnZona, partesFechaCaja } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

type FilaPartidoModuloProps = {
  partido: PartidoAdmin
  onAbrir: () => void
  /** Botones propios del rol, a la izquierda del estado (Admin: "Actualizar resultado"). */
  acciones?: ReactNode
  /**
   * Reserva siempre el hueco de `acciones` (44 px), aunque esta fila no
   * tenga ninguna: así la columna del marcador queda en la misma posición
   * en todas las filas de la lista (Admin, donde solo algunas lo llevan).
   */
  huecoAcciones?: boolean
  /**
   * Feature #799: reserva la casilla de la posición en la clasificación
   * junto a cada escudo. La pasa la lista si alguno de sus partidos tiene
   * posición, para que los equipos queden alineados en todas las filas.
   */
  conPosicion?: boolean
}

/** `propio`: el equipo de la fila; `destacado`: en negrita (el propio y, en un derbi, también su rival, que es del club). */
type Lado = { nombre: string; clubIdExterno: string | null; propio: boolean; destacado: boolean; posicion: number | null | undefined }

/**
 * Fila de un partido del módulo Partidos (feature #704, épica #703 ·
 * mockup `docs/mockups/matches/Partidos_Entrenador_Desktop.png`), la misma
 * para próximos y disputados:
 *
 * - casilla de fecha rellena (`bg-club/10`, como `CalendarioPartidosCard`);
 * - "EQUIPO · Jornada N · competición" (la jornada, feature #807, antes
 *   de la competición: así no la recorta el «…») y, debajo, los dos equipos con su escudo en el
 *   orden local–visitante (el propio en negrita), separados por "-" o, si
 *   ya se jugó, por el marcador en sets visto desde el local — centrado
 *   entre ambos: el local se alinea a la derecha (nombre · escudo) y el
 *   visitante a la izquierda (escudo · nombre);
 * - a la derecha, hora y lugar si está pendiente, o los parciales por set si
 *   está finalizado (también desde el local);
 * - [acciones del rol] · estado (`StatusBadge`) · `ChevronRight`.
 *
 * Feature #799: con `conPosicion`, la posición con la que cada equipo llegó
 * al partido («3º») en una casilla de ancho fijo junto al escudo, del lado
 * del marcador (por debajo de `lg`, delante del escudo); y «Resultado
 * manual» bajo los parciales si el marcador lo puso un administrador.
 *
 * Feature #860: un partido finalizado con acta (`actaUrl`) lleva «Acta»
 * (`EnlaceActa`) a la derecha, antes de las acciones del rol.
 *
 * Feature #868: bajo «Acta», «Resultados jornada» (`EnlaceResultadosJornada`,
 * variante `fila`) y, con competición sincronizada, el nombre del rival abre
 * su análisis (`AnalisisRivalModal`) sin entrar en el detalle. El nombre está
 * dentro del botón de la fila, así que es un `span` pulsable (el análisis
 * también se alcanza con teclado desde el detalle) y la modal cuelga de la
 * fila, no del botón: los clics de una modal burbujean por el árbol de React.
 *
 * Feature #870: si el rival es «DESCANSA» (jornada en la que el equipo
 * descansa), en lugar del enfrentamiento sale «Descansa esta jornada», sin
 * hora, lugar, estado ni detalle (no es un partido). Cuando la jornada ha
 * terminado (`jornadaTerminada`) lleva «Resultados jornada».
 *
 * Sin datos de sets (partido manual) el marcador es "—": no se inventa un
 * resultado. Por debajo de `lg` (móvil y tablet, sin mockup propio): la
 * columna de hora/lugar o parciales baja bajo los equipos, los dos equipos
 * van uno encima del otro con el marcador a su derecha, y [acciones] ·
 * estado · › bajan a su propia línea — con todo en una fila, el ancho fijo
 * de ese bloque y del marcador dejaban sin sitio los nombres (feature #728:
 * la web pública se consulta sobre todo desde el móvil).
 */
export default function FilaPartidoModulo({ partido, onAbrir, acciones, huecoAcciones = false, conPosicion = false }: FilaPartidoModuloProps) {
  const zona = useZonaClub()
  const fecha = new Date(partido.fechaHora)
  const porConfirmar = !!partido.fechaPorConfirmar
  const { diaSemana, dia: diaNumero, mes } = partesFechaCaja(fecha, zona)
  const hora = porConfirmar ? TEXTO_FECHA_POR_CONFIRMAR : horaEnZona(fecha, zona)

  const [analisisAbierto, setAnalisisAbierto] = useState(false)
  const cargarAnalisis = useCargarAnalisisRival()
  const rivalConAnalisis = !!cargarAnalisis && !!partido.competicionId

  // Feature #1066: nuestro equipo abre su información (app) o sus últimos resultados (web pública).
  const [equipoAbierto, setEquipoAbierto] = useState(false)
  const equipoPulsable = useEquipoPulsable(partido.equipoId)

  const propio: Lado = { nombre: partido.equipoNombre, clubIdExterno: partido.clubIdExterno, propio: true, destacado: true, posicion: partido.posicionPropia }
  // Feature #1089: en un derbi el rival también es del club y va resaltado como el propio.
  const rival: Lado = {
    nombre: partido.rival,
    clubIdExterno: partido.rivalClubIdExterno,
    propio: false,
    destacado: !!partido.derbiClave,
    posicion: partido.posicionRival,
  }
  const [local, visitante] = partido.esLocal ? [propio, rival] : [rival, propio]

  const descansa = esEquipoDescanso(partido.rival)
  const jugado = partidoJugado(partido)
  const haySets = jugado && partido.setsFavor !== null && partido.setsContra !== null
  const marcador = haySets
    ? partido.esLocal
      ? `${partido.setsFavor} - ${partido.setsContra}`
      : `${partido.setsContra} - ${partido.setsFavor}`
    : null
  const parciales = jugado
    ? formatearDetalleSets(
        partido.detalleSets && (partido.esLocal ? partido.detalleSets : partido.detalleSets.map((s) => ({ favor: s.contra, contra: s.favor })))
      )
    : null
  const lugar = textoLugarPartido(partido)
  const etiquetaEstado = partido.resultadoProvisional ? ETIQUETA_RESULTADO_PROVISIONAL : (ETIQUETA_ESTADO_PARTIDO[partido.estado] ?? partido.estado)

  // Simétrico respecto al marcador, como un marcador deportivo: el local
  // pegado a él por la derecha (nombre · escudo), el visitante por la
  // izquierda (escudo · nombre), así queda a la misma distancia de ambos.
  // Por debajo de `lg`, uno encima del otro (escudo · nombre los dos).
  const equipo = (lado: Lado, alLado: 'izquierda' | 'derecha') => (
    <span
      className={`flex min-w-0 items-center gap-2 col-start-1 ${
        alLado === 'izquierda' ? 'row-start-1 lg:flex-row-reverse lg:justify-start lg:text-right' : 'row-start-2 lg:col-start-3 lg:row-start-1'
      }`}
    >
      {conPosicion && (
        <span
          title="Posición en la clasificación al comenzar el partido"
          className="w-7 shrink-0 text-center font-body text-xs font-medium text-text-secondary"
        >
          {textoPosicion(lado.posicion)}
        </span>
      )}
      <EscudoEquipo clubIdExterno={lado.clubIdExterno} proveedorCode={partido.proveedorCode} grande propio={lado.propio} />
      {!lado.propio && rivalConAnalisis ? (
        <span
          onClick={(e) => {
            e.stopPropagation()
            setAnalisisAbierto(true)
          }}
          title="Ver análisis del rival"
          className={`min-w-0 cursor-pointer truncate font-body text-sm text-club underline decoration-dotted underline-offset-2 hover:text-club/80 ${
            lado.destacado ? 'font-semibold' : ''
          }`}
        >
          {lado.nombre}
        </span>
      ) : (
        lado.propio && equipoPulsable ? (
          <span
            onClick={(e) => {
              e.stopPropagation()
              setEquipoAbierto(true)
            }}
            title="Ver información del equipo"
            className="min-w-0 cursor-pointer truncate font-body text-sm font-semibold text-club underline decoration-dotted underline-offset-2 hover:text-club/80"
          >
            {lado.nombre}
          </span>
        ) : (
          <span className={`truncate font-body text-sm ${lado.destacado ? 'font-semibold text-ink' : 'text-ink'}`}>{lado.nombre}</span>
        )
      )}
    </span>
  )

  const detalle = descansa ? null : jugado ? (
    (parciales || partido.resultadoManual) && (
      <div className="flex flex-col items-start gap-1">
        {parciales && <p className="font-body text-xs text-text-secondary">{parciales}</p>}
        {partido.resultadoManual && <StatusBadge label={ETIQUETA_RESULTADO_MANUAL} tono="neutral" />}
      </div>
    )
  ) : (
    <div className="flex flex-col gap-0.5 font-body text-xs text-text-secondary">
      <span className="flex items-center gap-1.5">
        <Clock size={14} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
        {hora}
      </span>
      {lugar && (
        <span className="flex items-start gap-1.5">
          <MapPin size={14} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
          <span className="line-clamp-2">{lugar}</span>
        </span>
      )}
    </div>
  )

  const Principal = descansa ? 'div' : 'button'

  return (
    // Orden de la derecha: [acciones] · estado · ›. Un botón no puede ir
    // dentro de otro, así que estado y ChevronRight son una segunda zona
    // pulsable (fuera del orden de tabulación y oculta a lectores de
    // pantalla: el botón principal ya lleva el estado en texto accesible).
    <div className="flex flex-wrap items-stretch gap-x-2 hover:bg-marfil lg:flex-nowrap">
      <Principal {...(descansa ? {} : { type: 'button' as const, onClick: onAbrir })} className="flex min-w-0 flex-1 basis-full items-center gap-3 py-3 text-left lg:basis-auto lg:gap-4">
        <div className="flex w-14 shrink-0 flex-col items-center rounded-lg bg-club/10 py-1.5 font-body text-xs leading-tight text-club">
          <span>{diaSemana}</span>
          <span className="font-display text-xl font-bold">{diaNumero}</span>
          <span>{mes}</span>
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate font-body text-xs text-text-secondary">
            <span className="font-semibold uppercase text-ink">{partido.equipoNombre}</span>
            {partido.jornada && (
              <>
                {' · '}
                <span className="font-medium text-ink">Jornada {partido.jornada}</span>
              </>
            )}
            {partido.competicionEtiqueta && ` · ${partido.competicionEtiqueta}`}
          </p>
          {/*
           * Tres columnas fijas (local | marcador | visitante): el marcador
           * centrado en su propia columna de 5rem, con aire a ambos lados, y
           * los equipos alineados de una fila a otra, como en el mockup.
           */}
          {descansa ? (
            <div className="mt-1.5 flex min-w-0 items-center gap-2">
              <EscudoEquipo clubIdExterno={partido.clubIdExterno} proveedorCode={partido.proveedorCode} grande propio />
              <span className="truncate font-body text-sm text-ink">
                <span className="font-semibold">{partido.equipoNombre}</span>
                {' · '}
                <span className="text-text-secondary">{TEXTO_DESCANSA_JORNADA}</span>
              </span>
            </div>
          ) : (
          <div className="mt-1.5 grid max-w-sm grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 lg:max-w-none lg:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)] lg:gap-3">
            {equipo(local, 'izquierda')}
            <span className="col-start-2 row-span-2 row-start-1 flex justify-center lg:row-span-1">
              {marcador ? (
                <span className={`rounded-lg bg-marfil px-2 py-0.5 font-display text-base font-bold whitespace-nowrap ${claseResultado(partido)}`}>
                  {marcador}
                </span>
              ) : (
                <span className="font-body text-sm font-bold text-text-secondary">{jugado ? '—' : '-'}</span>
              )}
            </span>
            {equipo(visitante, 'derecha')}
          </div>
          )}
          <div className="mt-2 lg:hidden">{detalle}</div>
        </div>

        <div className="hidden w-48 shrink-0 lg:block">{detalle}</div>
        <span className="sr-only">{descansa ? TEXTO_DESCANSA_JORNADA : etiquetaEstado}</span>
      </Principal>

      {/*
       * Ancho fijo (más el hueco de `acciones` si se reserva): el estado
       * ("Confirmado", "Solicitud de aplazamiento"…) cambia de una fila a
       * otra y, con ancho libre, desplazaba la columna del marcador. Dentro,
       * todo pegado a la derecha: [acciones] estado ›.
       */}
      <div className={`flex shrink-0 basis-full items-center justify-end gap-1 pb-3 lg:basis-auto lg:pb-0 ${huecoAcciones ? 'lg:w-60' : 'lg:w-48'}`}>
        {/* Feature #860: el acta de un partido finalizado, antes de las acciones del rol. */}
        {descansa ? (
          partido.jornadaTerminada && (
            <EnlaceResultadosJornada partidoId={partido.id} competicionId={partido.competicionId} jornada={partido.jornada} variante="fila" />
          )
        ) : (
          jugado && (partido.actaUrl || partido.actaLiga || partido.competicionId) && (
          <div className="flex flex-col items-end">
            {(partido.actaUrl || partido.actaLiga) && <EnlaceActa url={partido.actaUrl} actaLiga={partido.actaLiga} />}
            {/* Feature #868 */}
            <EnlaceResultadosJornada partidoId={partido.id} competicionId={partido.competicionId} jornada={partido.jornada} variante="fila" />
          </div>
          )
        )}
        {!descansa && acciones}
        {!descansa && (
          <button type="button" onClick={onAbrir} tabIndex={-1} aria-hidden="true" className="flex items-center gap-2 self-stretch">
            <StatusBadge label={etiquetaEstado} tono={partido.resultadoProvisional ? 'neutral' : (TONO_ESTADO_PARTIDO[partido.estado] ?? 'neutral')} />
            <ChevronRight size={18} strokeWidth={1.75} className="text-text-secondary" />
          </button>
        )}
      </div>

      {equipoAbierto && partido.equipoId && (
        <ModalEquipo
          equipoId={partido.equipoId}
          nombre={partido.equipoNombre}
          clubIdExterno={partido.clubIdExterno}
          proveedorCode={partido.proveedorCode}
          onCerrar={() => setEquipoAbierto(false)}
        />
      )}

      {analisisAbierto && cargarAnalisis && (
        <AnalisisRivalModal
          partidoId={partido.id}
          rival={partido.rival}
          rivalClubIdExterno={partido.rivalClubIdExterno}
          proveedorCode={partido.proveedorCode}
          equipoNombre={partido.equipoNombre}
          cargar={cargarAnalisis}
          onCerrar={() => setAnalisisAbierto(false)}
        />
      )}
    </div>
  )
}

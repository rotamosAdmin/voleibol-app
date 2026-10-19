'use client'

import { ChevronRight, Clock, MapPin } from 'lucide-react'
import StatusBadge from '@/components/ui/StatusBadge'
import type { PartidoLigaVista } from '@/lib/ligas/resultadosLigaDb'
import { ETIQUETA_ESTADO_PARTIDO_LIGA, TONO_ESTADO_PARTIDO_LIGA } from '@/lib/ligas/resultadoPartidoLiga'
import EscudoPartidoLiga from './EscudoPartidoLiga'
import { textoParcialesLiga } from './textoPartidoLiga'

/**
 * Fila de un partido de liga (feature #831): la misma anatomía que
 * `FilaPartidoModulo` del módulo Partidos (casilla de fecha, «LIGA · Jornada
 * N», local – marcador – visitante, hora y lugar o parciales, estado y `›`),
 * con el escudo del club de cada equipo (feature #875; `Shield` si no tiene) y
 * sin posición en la tabla. El marcador se ve en cuanto hay sets anotados
 * (también en curso).
 */
export default function FilaPartidoLiga({ partido, onAbrir }: { partido: PartidoLigaVista; onAbrir: () => void }) {
  const fecha = new Date(partido.fechaHora)
  const diaSemana = fecha.toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'Europe/Madrid' }).slice(0, 3).toUpperCase()
  const diaNumero = fecha.toLocaleDateString('es-ES', { day: '2-digit', timeZone: 'Europe/Madrid' })
  const mes = fecha.toLocaleDateString('es-ES', { month: 'short', timeZone: 'Europe/Madrid' }).slice(0, 3).toUpperCase()
  const hora = fecha.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })

  const haySets = partido.setsLocal !== null && partido.setsVisitante !== null
  const marcador = haySets ? `${partido.setsLocal} - ${partido.setsVisitante}` : null
  const etiquetaEstado = ETIQUETA_ESTADO_PARTIDO_LIGA[partido.estado]
  const conParciales = partido.estado === 'finalizado' || partido.estado === 'en_curso'
  const parciales = conParciales ? textoParcialesLiga(partido.sets) : null

  const equipo = (nombre: string, escudoUrl: string | null, alLado: 'izquierda' | 'derecha') => (
    <span
      className={`col-start-1 flex min-w-0 items-center gap-2 ${
        alLado === 'izquierda' ? 'row-start-1 lg:justify-end lg:text-right' : 'row-start-2 lg:col-start-3 lg:row-start-1'
      }`}
    >
      <EscudoPartidoLiga url={escudoUrl} nombre={nombre} />
      <span className="truncate font-body text-sm text-ink">{nombre}</span>
    </span>
  )

  const detalle = parciales ? (
    <p className="font-body text-xs text-text-secondary">{parciales}</p>
  ) : (
    <div className="flex flex-col gap-0.5 font-body text-xs text-text-secondary">
      <span className="flex items-center gap-1.5">
        <Clock size={14} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
        {hora}
      </span>
      <span className="flex items-start gap-1.5">
        <MapPin size={14} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
        <span className="line-clamp-2">
          {partido.pabellonNombre} · {partido.canchaNombre}
        </span>
      </span>
    </div>
  )

  return (
    <div className="flex flex-wrap items-stretch gap-x-2 hover:bg-marfil lg:flex-nowrap">
      <button type="button" onClick={onAbrir} className="flex min-w-0 flex-1 basis-full items-center gap-3 py-3 text-left lg:basis-auto lg:gap-4">
        <div className="flex w-14 shrink-0 flex-col items-center rounded-lg bg-club/10 py-1.5 font-body text-xs leading-tight text-club">
          <span>{diaSemana}</span>
          <span className="font-display text-xl font-bold">{diaNumero}</span>
          <span>{mes}</span>
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate font-body text-xs text-text-secondary">
            <span className="font-semibold uppercase text-ink">{partido.ligaNombre}</span>
            {' · '}
            <span className="font-medium text-ink">Jornada {partido.jornadaNumero}</span>
          </p>
          <div className="mt-1.5 grid max-w-sm grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 lg:max-w-none lg:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)] lg:gap-3">
            {equipo(partido.localNombre, partido.localEscudoUrl, 'izquierda')}
            <span className="col-start-2 row-span-2 row-start-1 flex justify-center lg:row-span-1">
              {marcador ? (
                <span className="whitespace-nowrap rounded-lg bg-marfil px-2 py-0.5 font-display text-base font-bold text-club">{marcador}</span>
              ) : (
                <span className="font-body text-sm font-bold text-text-secondary">-</span>
              )}
            </span>
            {equipo(partido.visitanteNombre, partido.visitanteEscudoUrl, 'derecha')}
          </div>
          <div className="mt-2 lg:hidden">{detalle}</div>
        </div>

        <div className="hidden w-48 shrink-0 lg:block">{detalle}</div>
        <span className="sr-only">{etiquetaEstado}</span>
      </button>

      <div className="flex shrink-0 basis-full items-center justify-end gap-1 pb-3 lg:w-40 lg:basis-auto lg:pb-0">
        <button type="button" onClick={onAbrir} tabIndex={-1} aria-hidden="true" className="flex items-center gap-2 self-stretch">
          <StatusBadge label={etiquetaEstado} tono={TONO_ESTADO_PARTIDO_LIGA[partido.estado]} />
          <ChevronRight size={18} strokeWidth={1.75} className="text-text-secondary" />
        </button>
      </div>
    </div>
  )
}

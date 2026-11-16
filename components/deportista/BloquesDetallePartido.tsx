'use client'

import { ReactNode } from 'react'
import { Hash, Layers, MapPin, Shield, Tag, User } from 'lucide-react'
import { CATEGORIAS, etiquetaDe, etiquetaTipoPartido } from '@/lib/clasificacionEquipos'
import { urlEscudo } from '@/lib/competiciones/urlEscudo'
import { proveedorUsaEscudoDelClub } from '@/lib/competiciones/escudoDelClubPropio'
import { useEscudoClub } from '@/components/ProveedorEscudoClub'
import { esEquipoDescanso, textoContraRival } from '@/lib/partidos/descanso'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import EquipoDetallePartido from '@/components/partidos/EquipoDetallePartido'
import { partesFechaCaja } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import type { PartidoCabeceraDetalle } from './CabeceraDetallePartido'

/**
 * Bloques que comparten el detalle de un partido por jugar (`CabeceraDetallePartido`) y el de uno ya
 * jugado (`DetallePartidoJugadoModal`): misma composición (mockup `detalleProximoPartido.png`), con
 * lo que cambia (hora, insignias, centro del marcador) como props.
 */

/** Caja de fecha, rival contra equipo, hora y lugar, y a la derecha la(s) insignia(s) que aporte cada detalle. */
export function EncabezadoPartido({
  partido,
  hora,
  insignias,
  huecoCerrar,
}: {
  partido: PartidoCabeceraDetalle
  /** La hora ya formateada (o «por confirmar»). */
  hora: string
  insignias: ReactNode
  /** Feature #741: hueco a la derecha de la primera fila para la `X` de `Modal` (`conCerrar`). */
  huecoCerrar?: boolean
}) {
  const zona = useZonaClub()
  const { diaSemana, dia, mes } = partesFechaCaja(new Date(partido.fechaHora), zona)
  const lugar = textoLugarPartido(partido)

  return (
    <div className={`flex items-start gap-3 ${huecoCerrar ? 'pr-8' : ''}`}>
      <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-lg border border-line bg-marfil py-2 font-body">
        <span className="text-[10px] font-semibold text-text-secondary">{diaSemana}</span>
        <span className="font-display text-xl font-bold text-ink">{dia}</span>
        <span className="text-[10px] font-semibold text-text-secondary">{mes}</span>
      </div>

      <div className="min-w-0 flex-1">
        <h2 className="font-body text-base font-bold text-ink">{textoContraRival(partido.equipoNombre, partido.rival)}</h2>
        <p className="mt-0.5 truncate font-body text-sm text-text-secondary">
          {hora}
          {lugar ? ` · ${lugar}` : ''}
        </p>
      </div>

      {insignias}
    </div>
  )
}

/**
 * Los dos equipos con sus escudos y, entre ellos, `centro` (el «vs» o el marcador).
 *
 * Issue #520: columnas de ancho fijo + `items-start` mantienen los escudos siempre arriba aunque un
 * nombre sea más largo que el otro, con el centro en su propia caja de la altura del escudo (`h-12`).
 */
export function EscudosPartido({ partido, centro }: { partido: PartidoCabeceraDetalle; centro: ReactNode }) {
  const descansa = esEquipoDescanso(partido.rival)
  const esSincronizado = partido.origen === 'sincronizado' && !!partido.proveedorCode
  const escudoClub = useEscudoClub()
  // Feature #1090: sin escudo del organizador (ADS), el de nuestro equipo es el del club.
  const escudoPropioSrc =
    esSincronizado && partido.clubIdExterno
      ? urlEscudo(partido.proveedorCode!, partido.clubIdExterno)
      : proveedorUsaEscudoDelClub(partido.proveedorCode)
        ? escudoClub
        : null
  const escudoRivalSrc =
    esSincronizado && partido.rivalClubIdExterno ? urlEscudo(partido.proveedorCode!, partido.rivalClubIdExterno) : null

  return (
    <div className="mt-4 flex items-start justify-center gap-4 rounded-lg border border-line bg-marfil py-4">
      <EquipoDetallePartido
        nombre={partido.equipoNombre}
        escudoSrc={escudoPropioSrc}
        propio
        posicion={partido.posicionPropia}
        equipo={{ id: partido.equipoId, clubIdExterno: partido.clubIdExterno, proveedorCode: partido.proveedorCode }}
      />
      {!descansa && (
        <>
          <div className="flex h-12 shrink-0 items-center">{centro}</div>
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
  )
}

/** «Información del partido»: categoría, equipo, rival, tipo, jornada e instalación. */
export function InformacionPartido({ partido }: { partido: PartidoCabeceraDetalle }) {
  const descansa = esEquipoDescanso(partido.rival)
  const lugar = textoLugarPartido(partido)
  const categoria = [etiquetaDe(CATEGORIAS, partido.categoria), partido.competicionGrupo].filter(Boolean).join(' - ')

  return (
    <>
      <h3 className="font-body text-sm font-bold text-ink">Información del partido</h3>

      <dl className="mt-3 flex flex-col gap-3">
        <FilaInformacion icono={<Layers size={18} strokeWidth={1.75} />} etiqueta="Categoría" valor={categoria || '—'} />
        <FilaInformacion icono={<User size={18} strokeWidth={1.75} />} etiqueta="Equipo" valor={partido.equipoNombre} />
        {!descansa && <FilaInformacion icono={<Shield size={18} strokeWidth={1.75} />} etiqueta="Rival" valor={partido.rival} />}
        <FilaInformacion icono={<Tag size={18} strokeWidth={1.75} />} etiqueta="Tipo" valor={etiquetaTipoPartido(partido)} />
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

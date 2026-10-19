'use client'

import { ReactNode } from 'react'
import { Hash, Layers, MapPin, Shield, Tag, User } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { CATEGORIAS, claseTipoLiga, etiquetaDe, etiquetaTipoPartido } from '@/lib/clasificacionEquipos'
import { formatearDetalleSets } from '@/lib/formatearDetalleSets'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { urlEscudo } from '@/lib/competiciones/urlEscudo'
import StatusBadge from '@/components/ui/StatusBadge'
import { esEquipoDescanso, textoContraRival } from '@/lib/partidos/descanso'
import EquipoDetallePartido from '@/components/partidos/EquipoDetallePartido'
import EnlaceActa from '@/components/partidos/EnlaceActa'
import EnlaceResultadosJornada from '@/components/partidos/EnlaceResultadosJornada'
import { ETIQUETA_RESULTADO_MANUAL } from '@/lib/partidos/resultadoManual'

type DetallePartidoJugadoModalProps = {
  partido: PartidoCalendarioDeportista
  onCerrar: () => void
  /** Feature #755: contenido bajo "Información del partido" — «Gestionar partido» en Administración. Mismo criterio que el `pie` de `DetalleProximoPartidoModal`. */
  pie?: ReactNode
}

/**
 * Detalle de solo lectura de un partido ya jugado, abierto desde una fila de
 * `CalendarioPartidosCard`/`DetalleCalendarioPartidosModal` (issue #444,
 * épica #430). Sin mockup propio (los mockups de la #444 no cubren el
 * detalle de un partido pasado) — reutiliza la misma composición visual que
 * `DetalleProximoPartidoModal` (issue #436: cabecera con fecha/equipos/badge
 * de tipo, bloque de escudos, "Información del partido") pero sin el
 * recuadro de Google Maps ni el toggle de asistencia: no tienen sentido
 * sobre un partido que ya ocurrió. El bloque de escudos añade el resultado
 * en sets entre ambos (en vez de "vs"), con el mismo criterio de color que
 * `ListaResultadosCompacta` (issue #467): verde si se ganó, rojo si no.
 * Escudos reales de ambos equipos (issue #460, corregido en la #488: esta
 * composición se quedó con el icono `Shield` fijo al copiarse de
 * `DetalleProximoPartidoModal`, sin la lógica de la #460) — mismo criterio
 * que ese modal: solo si `origen === 'sincronizado'` y el proveedor dio el
 * id de club y su propio código (`proveedorCode`, issue #505), con fallback
 * a `Shield` si falta alguno o si la imagen falla al cargar.
 *
 * Issue #538: el badge/fila "Tipo" usan `etiquetaTipoPartido` en vez del
 * `tipoLiga` genérico a pelo — con competición sincronizada enlazada,
 * muestran su `tipoCompeticion` real (mismo criterio que la fila de origen).
 */
export default function DetallePartidoJugadoModal({ partido, onCerrar, pie }: DetallePartidoJugadoModalProps) {
  const descansa = esEquipoDescanso(partido.rival)
  const fecha = new Date(partido.fechaHora)
  const hora = fecha.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
  const diaSemana = fecha.toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'Europe/Madrid' }).slice(0, 3).toUpperCase()
  const dia = fecha.toLocaleDateString('es-ES', { day: '2-digit', timeZone: 'Europe/Madrid' })
  const mes = fecha.toLocaleDateString('es-ES', { month: 'short', timeZone: 'Europe/Madrid' }).slice(0, 3).toUpperCase()

  const lugar = textoLugarPartido(partido)
  const etiquetaTipo = etiquetaTipoPartido(partido)
  const categoria = [etiquetaDe(CATEGORIAS, partido.categoria), partido.competicionGrupo].filter(Boolean).join(' - ')
  const haySets = partido.setsFavor !== null && partido.setsContra !== null
  const gano = haySets && partido.setsFavor! > partido.setsContra!
  const detalleSetsTexto = formatearDetalleSets(partido.detalleSets)

  const esSincronizado = partido.origen === 'sincronizado' && !!partido.proveedorCode
  const escudoPropioSrc =
    esSincronizado && partido.clubIdExterno ? urlEscudo(partido.proveedorCode!, partido.clubIdExterno) : null
  const escudoRivalSrc =
    esSincronizado && partido.rivalClubIdExterno ? urlEscudo(partido.proveedorCode!, partido.rivalClubIdExterno) : null

  return (
    <Modal onCerrar={onCerrar} conCerrar>
      <div className="flex items-start gap-3 pr-8">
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

        <span
          className={`max-w-[9rem] shrink-0 truncate rounded-full px-3 py-1 text-center font-body text-xs font-medium ${claseTipoLiga(partido.tipoLiga)}`}
        >
          {etiquetaTipo}
        </span>
      </div>

      {/*
       * Issue #520: filas de ancho libre + `items-center` dejaban que el
       * nombre de equipo más largo empujara su columna a envolver en varias
       * líneas y, con nombres cortos, a que una columna más alta desalineara
       * verticalmente los escudos de la otra (cada columna se centraba en su
       * propia altura, no en la fila). Columnas de ancho fijo + `items-start`
       * alinean siempre los escudos arriba, y el marcador en su propia caja
       * de la altura del escudo (`h-12`) con `whitespace-nowrap` evita que
       * "3 - 0" se parta en dos líneas cuando el nombre largo comprimía el
       * espacio disponible.
       */}
      <div className="mt-4 flex items-start justify-center gap-4 rounded-lg border border-line bg-marfil py-4">
        <EquipoDetallePartido nombre={partido.equipoNombre} escudoSrc={escudoPropioSrc} propio posicion={partido.posicionPropia} />
        {!descansa && (
          <>
          <div className="flex h-12 shrink-0 items-center">
            {haySets ? (
              <span className={`whitespace-nowrap font-display text-2xl font-bold ${gano ? 'text-club' : 'text-danger'}`}>
                {partido.setsFavor} - {partido.setsContra}
              </span>
            ) : (
              <span className="whitespace-nowrap font-body text-xs font-medium text-text-secondary">vs</span>
            )}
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

      {detalleSetsTexto && <p className="mt-2 text-center font-body text-xs text-text-secondary">{detalleSetsTexto}</p>}
      {partido.resultadoManual && (
        <div className="mt-2 flex justify-center">
          <StatusBadge label={ETIQUETA_RESULTADO_MANUAL} tono="neutral" />
        </div>
      )}
      {/* Features #860 y #877 */}
      {(partido.actaUrl || partido.actaLiga) && (
        <div className="mt-1 flex justify-center">
          <EnlaceActa url={partido.actaUrl} actaLiga={partido.actaLiga} variante="detalle" />
        </div>
      )}
      {/* Feature #868: bajo el acta; solo con competición sincronizada y jornada. */}
      <div className="flex justify-center">
        <EnlaceResultadosJornada partidoId={partido.id} competicionId={partido.competicionId} jornada={partido.jornada} />
      </div>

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

      {pie}
    </Modal>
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

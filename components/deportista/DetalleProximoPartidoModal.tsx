'use client'

import { ReactNode, useState } from 'react'
import { Check, CircleX, Hash, Layers, MapPin, Shield, Tag, User } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { CATEGORIAS, claseTipoLiga, etiquetaDe, etiquetaTipoPartido } from '@/lib/clasificacionEquipos'
import type { ProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import { enlaceComoLlegar } from '@/lib/mapas/enlaceComoLlegar'

type EstadoAsistencia = 'confirmado' | 'rechazado'

type DetalleProximoPartidoModalProps = {
  partido: ProximoPartidoDeportista
  estadoInicial?: EstadoAsistencia | null
  onCerrar: () => void
  /** Issue #532: oculta "¿Asistirás?" (toggle + motivo + Guardar) — el entrenador ve el mismo detalle de solo lectura; ese guardado va a `/api/deportistas/asistencia` y no le corresponde. */
  sinAsistencia?: boolean
}

/**
 * Modal de detalle de "Próximo partido" — componente contractual, ver
 * mockup `public/components/detalleProximoPartido.png` (issue #436, épica
 * #430). Reutiliza `Modal` (issue #203) sin su `titulo` estándar, mismo
 * criterio que `DetalleProximoEntrenamientoModal` (issue #435).
 *
 * El badge de tipo (mockup: pastilla verde "Liga") y la fila "Tipo" de
 * "Información del partido" reutilizan `tipoLiga`/`claseTipoLiga` de
 * `lib/clasificacionEquipos.ts` en vez del texto literal del mockup — mismo
 * criterio ya fijado por el usuario para `BloqueProximosPartidos` (issue
 * #382, docs/DESIGN.md §"Resumen"): "Liga" no es una distinción que exista
 * en `partidos`, y el tipo de liga real del equipo sí. Issue #538: el texto
 * (`etiquetaTipoPartido`) prefiere el `tipoCompeticion` real de la
 * competición sincronizada enlazada al partido, si la hay, sobre ese tipo de
 * liga genérico — mismo criterio que `DetallePartidoJugadoModal`/
 * `CalendarioPartidosCard`; el color del badge sigue viniendo de `tipoLiga`.
 *
 * El mockup muestra los escudos reales de ambos equipos — issue #460: solo
 * disponibles cuando el partido viene de una competición sincronizada
 * (`partido.origen === 'sincronizado'`) y el proveedor nos dio el id de club
 * de ambos equipos (`clubIdExterno`/`rivalClubIdExterno`) y su propio código
 * (`proveedorCode`, issue #505 — antes solo existía FMVB), vía el proxy
 * `/api/escudos/[proveedor]/[clubIdExterno]`. En partidos manuales/amistosos,
 * o si la imagen falla al cargar (p. ej. la federación caída), se mantiene
 * el icono `Shield` neutro de siempre en vez de simular un escudo que no existe.
 *
 * Issue #437 (decisión explícita del usuario): el modal ya tiene el mismo
 * toggle confirmado/rechazado (`Check`/`CircleX`) + `FormField` de motivo +
 * "Guardar" que `DetalleProximoEntrenamientoModal` (issue #435) — se aparta
 * a propósito del mockup `detalleProximoPartido.png`, que solo mostraba
 * "Avisar ausencia" sin confirmación en positivo, porque los criterios de
 * aceptación de la #437 piden "Sí asistiré" también para partidos y no solo
 * para entrenamientos. Se reutiliza la misma composición en vez de inventar
 * una variante nueva. Si ya había una respuesta guardada
 * (`partido.respuestaActual`), el toggle y el motivo se precargan con ella
 * (mismo criterio que el modal de entrenamiento) para poder modificarla;
 * `estadoInicial` (botón rápido "Avisar ausencia" de la tarjeta) sigue
 * ganando sobre la respuesta guardada. `eventoId` de un partido nunca es
 * `null` (ver `obtenerProximoPartidoDeportista`), así que a diferencia del
 * modal de entrenamiento el toggle nunca necesita deshabilitarse por falta
 * de evento materializado. Issue #488 (sin mockup propio): con `jornada`
 * conocida, una fila más en "Información del partido" (icono `Hash`).
 */
export default function DetalleProximoPartidoModal({ partido, estadoInicial = null, onCerrar, sinAsistencia }: DetalleProximoPartidoModalProps) {
  const [estado, setEstado] = useState<EstadoAsistencia | null>(estadoInicial ?? partido.respuestaActual?.estado ?? null)
  const [motivo, setMotivo] = useState(partido.respuestaActual?.motivo ?? '')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [guardado, setGuardado] = useState(false)
  const [escudoPropioFallo, setEscudoPropioFallo] = useState(false)
  const [escudoRivalFallo, setEscudoRivalFallo] = useState(false)

  // Todo en Europe/Madrid (nunca la zona horaria del navegador) — mismo
  // criterio que lib/resumen/obtenerProximosPartidos.ts: `fechaHora` es un
  // timestamptz real, a diferencia de la fecha-sin-hora que usa
  // DetalleProximoEntrenamientoModal (esa sí puede fijar mediodía local sin
  // riesgo de cruzar de día).
  const fecha = new Date(partido.fechaHora)
  const hora = fecha.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
  const diaSemana = fecha.toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'Europe/Madrid' }).slice(0, 3).toUpperCase()
  const dia = fecha.toLocaleDateString('es-ES', { day: '2-digit', timeZone: 'Europe/Madrid' })
  const mes = fecha.toLocaleDateString('es-ES', { month: 'short', timeZone: 'Europe/Madrid' }).slice(0, 3).toUpperCase()

  const lugar = partido.esLocal
    ? [partido.pabellonNombre, partido.canchaNombre].filter(Boolean).join(' · ')
    : partido.lugar
  const enlaceMaps = partido.esLocal
    ? enlaceComoLlegar(partido.pabellonDireccion, partido.pabellonNombre)
    : enlaceComoLlegar(partido.direccion, partido.lugar)
  const etiquetaTipo = etiquetaTipoPartido(partido)
  const categoria = [etiquetaDe(CATEGORIAS, partido.categoria), partido.competicionGrupo].filter(Boolean).join(' - ')

  const esSincronizado = partido.origen === 'sincronizado' && !!partido.proveedorCode
  const escudoPropioSrc =
    esSincronizado && partido.clubIdExterno ? `/api/escudos/${partido.proveedorCode}/${partido.clubIdExterno}` : null
  const escudoRivalSrc =
    esSincronizado && partido.rivalClubIdExterno ? `/api/escudos/${partido.proveedorCode}/${partido.rivalClubIdExterno}` : null

  async function guardar() {
    if (!estado) return

    setGuardando(true)
    setError(null)

    try {
      const respuesta = await fetch('/api/deportistas/asistencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventoId: partido.eventoId, estado, motivo }),
      })
      const datos = await respuesta.json()

      if (!respuesta.ok) {
        setError(datos.error ?? 'No se ha podido guardar tu respuesta.')
        return
      }

      setGuardado(true)
    } catch {
      setError('No se ha podido guardar tu respuesta.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal onCerrar={onCerrar}>
      <div className="flex items-start gap-3">
        <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-lg border border-line bg-marfil py-2 font-body">
          <span className="text-[10px] font-semibold text-text-secondary">{diaSemana}</span>
          <span className="font-display text-xl font-bold text-ink">{dia}</span>
          <span className="text-[10px] font-semibold text-text-secondary">{mes}</span>
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="font-body text-base font-bold text-ink">
            {partido.equipoNombre} vs {partido.rival}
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
       * Issue #520 (mismo bug de `DetallePartidoJugadoModal`, misma
       * composición copiada): columnas de ancho libre + `items-center`
       * desalineaban los escudos cuando un nombre de equipo era más largo
       * que el otro (cada columna se centraba en su propia altura, no en la
       * fila). Columnas de ancho fijo + `items-start` los mantienen siempre
       * arriba, con el "vs" en su propia caja de la altura del escudo.
       */}
      <div className="mt-4 flex items-start justify-center gap-4 rounded-lg border border-line bg-marfil py-4">
        <div className="flex w-24 shrink-0 flex-col items-center gap-1">
          {escudoPropioSrc && !escudoPropioFallo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={escudoPropioSrc}
              alt=""
              className="h-12 w-12 rounded-full border border-line object-contain"
              onError={() => setEscudoPropioFallo(true)}
            />
          ) : (
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-club/10 text-club" aria-hidden="true">
              <Shield size={22} strokeWidth={1.75} />
            </span>
          )}
          <span className="text-center font-body text-xs font-medium text-ink">{partido.equipoNombre}</span>
        </div>
        <div className="flex h-12 shrink-0 items-center">
          <span className="whitespace-nowrap font-body text-xs font-medium text-text-secondary">vs</span>
        </div>
        <div className="flex w-24 shrink-0 flex-col items-center gap-1">
          {escudoRivalSrc && !escudoRivalFallo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={escudoRivalSrc}
              alt=""
              className="h-12 w-12 rounded-full border border-line object-contain"
              onError={() => setEscudoRivalFallo(true)}
            />
          ) : (
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-line/40 text-text-secondary" aria-hidden="true">
              <Shield size={22} strokeWidth={1.75} />
            </span>
          )}
          <span className="text-center font-body text-xs font-medium text-ink">{partido.rival}</span>
        </div>
      </div>

      {enlaceMaps && (
        <a
          href={enlaceMaps}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 flex h-11 items-center justify-center gap-1.5 rounded-lg bg-club font-body text-sm font-medium text-white transition-colors hover:bg-club/90"
        >
          <MapPin size={16} strokeWidth={1.75} aria-hidden="true" />
          Ver en Google Maps
        </a>
      )}

      <hr className="my-4 border-line" />

      <h3 className="font-body text-sm font-bold text-ink">Información del partido</h3>

      <dl className="mt-3 flex flex-col gap-3">
        <FilaInformacion icono={<Layers size={18} strokeWidth={1.75} />} etiqueta="Categoría" valor={categoria || '—'} />
        <FilaInformacion icono={<User size={18} strokeWidth={1.75} />} etiqueta="Equipo" valor={partido.equipoNombre} />
        <FilaInformacion icono={<Shield size={18} strokeWidth={1.75} />} etiqueta="Rival" valor={partido.rival} />
        <FilaInformacion icono={<Tag size={18} strokeWidth={1.75} />} etiqueta="Tipo" valor={etiquetaTipo} />
        {partido.jornada && <FilaInformacion icono={<Hash size={18} strokeWidth={1.75} />} etiqueta="Jornada" valor={partido.jornada} />}
        {lugar && <FilaInformacion icono={<MapPin size={18} strokeWidth={1.75} />} etiqueta="Instalación" valor={lugar} />}
      </dl>

      {!sinAsistencia && (
        <>
          <hr className="my-4 border-line" />

          <h3 className="font-body text-sm font-bold text-ink">¿Asistirás?</h3>

          <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="¿Asistirás?">
            <button
              type="button"
              onClick={() => setEstado('confirmado')}
              className={`flex h-11 items-center justify-center gap-1.5 rounded-lg font-body text-sm font-medium transition-colors ${
                estado === 'confirmado' ? 'bg-club text-white' : 'border border-club/30 bg-club/5 text-club hover:bg-club/10'
              }`}
            >
              <Check size={16} strokeWidth={2} aria-hidden="true" />
              Sí asistiré
            </button>
            <button
              type="button"
              onClick={() => setEstado('rechazado')}
              className={`flex h-11 items-center justify-center gap-1.5 rounded-lg font-body text-sm font-medium transition-colors ${
                estado === 'rechazado' ? 'bg-danger text-white' : 'border border-danger/30 bg-danger/5 text-danger hover:bg-danger/10'
              }`}
            >
              <CircleX size={16} strokeWidth={2} aria-hidden="true" />
              No puedo ir
            </button>
          </div>

          <div className="mt-3">
            <FormField label="Motivo (opcional)" htmlFor="motivo-asistencia-partido">
              <textarea
                id="motivo-asistencia-partido"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                rows={2}
                placeholder="Escribe un motivo…"
                className="rounded-lg border border-line px-3 py-2 text-sm font-body focus:border-club focus:outline-none"
              />
            </FormField>
          </div>

          {error && <p className="mt-3 font-body text-sm text-danger">{error}</p>}
          {guardado && <p className="mt-3 font-body text-sm text-success">Respuesta guardada.</p>}

          <PrimaryButton type="button" onClick={guardar} disabled={!estado || guardando} className="mt-4 w-full">
            {guardando ? 'Guardando…' : 'Guardar'}
          </PrimaryButton>
        </>
      )}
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

'use client'

import { ReactNode, useState } from 'react'
import { Info, Layers, MapPin, MessageSquareMore, Shield, Tag, User } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { CATEGORIAS, TIPOS_LIGA, claseTipoLiga, etiquetaDe } from '@/lib/clasificacionEquipos'
import type { ProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import { enlaceComoLlegar } from '@/lib/mapas/enlaceComoLlegar'

type DetalleProximoPartidoModalProps = {
  partido: ProximoPartidoDeportista
  onCerrar: () => void
}

/**
 * Modal de detalle de "Próximo partido" — componente contractual, ver
 * mockup `public/components/detalleProximoPartido.png` (issue #436, épica
 * #430). Reutiliza `Modal` (issue #203) sin su `titulo` estándar, mismo
 * criterio que `DetalleProximoEntrenamientoModal` (issue #435).
 *
 * El badge de tipo (mockup: pastilla verde "Liga") y la fila "Tipo" de
 * "Información del partido" reutilizan `tipoLiga`/`claseTipoLiga`/
 * `TIPOS_LIGA` de `lib/clasificacionEquipos.ts` en vez del texto literal del
 * mockup — mismo criterio ya fijado por el usuario para
 * `BloqueProximosPartidos` (issue #382, docs/DESIGN.md §"Resumen"): "Liga"
 * no es una distinción que exista en `partidos`, y el tipo de liga real del
 * equipo sí.
 *
 * El mockup muestra los escudos reales de ambos equipos; hoy no hay ningún
 * dato en el código para obtenerlos (issue #460, sub-issue de la épica #430,
 * cubrirá la integración real con la API de escudos de FMVB más adelante) —
 * el hueco "equipo vs rival" usa un icono `Shield` neutro en vez de simular
 * un escudo que no existe, mismo criterio que el recuadro de mapa sin
 * integración real de `DetalleProximoEntrenamientoModal`.
 *
 * Sin toggle confirmado/rechazado (a diferencia del modal de entrenamiento):
 * el mockup solo ofrece "Avisar ausencia" — la confirmación en positivo es
 * alcance de la #437, todavía abierta. `eventoId` de un partido nunca es
 * `null` (ver `obtenerProximoPartidoDeportista`), así que el botón nunca
 * necesita deshabilitarse por falta de evento materializado.
 */
export default function DetalleProximoPartidoModal({ partido, onCerrar }: DetalleProximoPartidoModalProps) {
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [avisado, setAvisado] = useState(false)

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
  const enlaceMaps = partido.esLocal ? enlaceComoLlegar(partido.pabellonDireccion, partido.pabellonNombre) : null
  const etiquetaTipoLiga = etiquetaDe(TIPOS_LIGA, partido.tipoLiga)
  const categoria = [etiquetaDe(CATEGORIAS, partido.categoria), partido.competicionGrupo].filter(Boolean).join(' - ')

  async function avisarAusencia() {
    setEnviando(true)
    setError(null)

    try {
      const respuesta = await fetch('/api/deportistas/asistencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventoId: partido.eventoId, estado: 'rechazado' }),
      })
      const datos = await respuesta.json()

      if (!respuesta.ok) {
        setError(datos.error ?? 'No se ha podido avisar de la ausencia.')
        return
      }

      setAvisado(true)
    } catch {
      setError('No se ha podido avisar de la ausencia.')
    } finally {
      setEnviando(false)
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

        <span className={`shrink-0 rounded-full px-3 py-1 font-body text-xs font-medium ${claseTipoLiga(partido.tipoLiga)}`}>
          {etiquetaTipoLiga}
        </span>
      </div>

      <div className="mt-4 flex items-center justify-center gap-4 rounded-lg border border-line bg-marfil py-4">
        <div className="flex flex-col items-center gap-1">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-club/10 text-club" aria-hidden="true">
            <Shield size={22} strokeWidth={1.75} />
          </span>
          <span className="font-body text-xs font-medium text-ink">{partido.equipoNombre}</span>
        </div>
        <span className="font-body text-xs font-medium text-text-secondary">vs</span>
        <div className="flex flex-col items-center gap-1">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-line/40 text-text-secondary" aria-hidden="true">
            <Shield size={22} strokeWidth={1.75} />
          </span>
          <span className="font-body text-xs font-medium text-ink">{partido.rival}</span>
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
        <FilaInformacion icono={<Tag size={18} strokeWidth={1.75} />} etiqueta="Tipo" valor={etiquetaTipoLiga} />
        {lugar && <FilaInformacion icono={<MapPin size={18} strokeWidth={1.75} />} etiqueta="Instalación" valor={lugar} />}
      </dl>

      {!avisado ? (
        <div className="mt-4 rounded-lg border border-success/20 bg-success/10 p-3">
          <div className="flex items-start gap-2">
            <Info size={18} strokeWidth={1.75} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
            <div>
              <p className="font-body text-sm font-bold text-ink">¿No puedes asistir?</p>
              <p className="font-body text-sm text-text-secondary">Avísalo al entrenador.</p>
            </div>
          </div>

          <button
            type="button"
            onClick={avisarAusencia}
            disabled={enviando}
            className="mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-danger/30 bg-danger/5 font-body text-sm font-medium text-danger transition-colors hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <MessageSquareMore size={16} strokeWidth={1.75} aria-hidden="true" />
            {enviando ? 'Avisando…' : 'Avisar ausencia'}
          </button>

          {error && <p className="mt-2 font-body text-sm text-danger">{error}</p>}
        </div>
      ) : (
        <p className="mt-4 font-body text-sm text-success">Ausencia avisada al entrenador.</p>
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

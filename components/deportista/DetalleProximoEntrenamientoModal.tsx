'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, CircleX, MapPin } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import StatusBadge from '@/components/ui/StatusBadge'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import type { ProximoEntrenamientoDeportista } from '@/lib/deportista/obtenerProximoEntrenamientoDeportista'
import { enlaceComoLlegar, enlaceEmbedMapa } from '@/lib/mapas/enlaceComoLlegar'
import { MENSAJE_CAMBIOS_SIN_GUARDAR, hayRespuestaSinGuardar } from './respuestaSinGuardar'

type EstadoAsistencia = 'confirmado' | 'rechazado'

type DetalleProximoEntrenamientoModalProps = {
  entrenamiento: ProximoEntrenamientoDeportista
  estadoInicial?: EstadoAsistencia | null
  onCerrar: () => void
  /** Feature #580: persona por la que se responde (un hijo, vista Familia) — se envía como `deportistaId` a `/api/deportistas/asistencia`. Sin ella, responde el propio usuario. */
  deportistaId?: string
}

const MESES_CORTOS = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC']
const DIAS_CORTOS = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB']

/**
 * Modal de detalle de "Próximo entrenamiento" — componente contractual, ver
 * mockup `docs/mockups/components/detalleProximoEntrenamiento.png` (issue #435,
 * épica #430). El recuadro embebe un mapa real (issue #438,
 * `lib/mapas/enlaceEmbedMapa`, sin API key) cuando hay dirección o nombre de
 * pabellón; si no hay ninguno de los dos, se mantiene el marcador de
 * posición (`MapPin`) — mismo criterio de "no simular datos que no existen"
 * que el escudo neutro de `DetalleProximoPartidoModal`. "Cómo llegar" ya
 * abre Google Maps de verdad con la dirección guardada del pabellón.
 *
 * Los botones "¿Asistirás?" solo quedan deshabilitados cuando ni `eventoId`
 * ni `horarioPlanificadoId` existen (entrenamiento puntual ya cancelado, o
 * fuera de la ventana de datos) — issue #540: un horario recurrente futuro
 * sin `eventoId` todavía se materializa bajo demanda (evento + sesión) al
 * guardar, en vez de exigir que el entrenador haya visitado antes su Inicio
 * ese mismo día (issue #458).
 *
 * Issue #437: si el deportista ya había respondido, el toggle y el motivo
 * se precargan con `entrenamiento.respuestaActual` — así "modificar la
 * respuesta antes del evento" es algo que se puede hacer de verdad desde la
 * interfaz, no solo algo que el `upsert` de `registrarRespuestaAsistenciaDeportista`
 * ya soportaba desde la #432. `estadoInicial` (botón rápido "No puedo
 * asistir" de la tarjeta) sigue ganando sobre la respuesta guardada: es una
 * intención explícita y más reciente del propio clic.
 *
 * Bugfix #686: "Guardar" con éxito refresca la página (la tarjeta muestra
 * la respuesta nueva) y cierra el modal; cerrarlo (clic fuera o Escape) con
 * una respuesta distinta de la guardada — también la que precarga
 * `estadoInicial` — pide confirmación (`respuestaSinGuardar.ts`).
 */
export default function DetalleProximoEntrenamientoModal({
  entrenamiento,
  estadoInicial = null,
  onCerrar,
  deportistaId,
}: DetalleProximoEntrenamientoModalProps) {
  const [estado, setEstado] = useState<EstadoAsistencia | null>(estadoInicial ?? entrenamiento.respuestaActual?.estado ?? null)
  const [motivo, setMotivo] = useState(entrenamiento.respuestaActual?.motivo ?? '')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  const fecha = new Date(`${entrenamiento.fecha}T12:00:00`)
  const lugar = [entrenamiento.pabellonNombre, entrenamiento.canchaNombre].filter(Boolean).join(' · ')
  const enlaceMaps = enlaceComoLlegar(entrenamiento.pabellonDireccion, entrenamiento.pabellonNombre)
  const enlaceMapaEmbebido = enlaceEmbedMapa(entrenamiento.pabellonDireccion, entrenamiento.pabellonNombre)
  const puedeResponder = entrenamiento.eventoId !== null || entrenamiento.horarioPlanificadoId !== null

  async function guardar() {
    if (!estado || !puedeResponder) return

    setGuardando(true)
    setError(null)

    try {
      const objetivo = entrenamiento.eventoId
        ? { eventoId: entrenamiento.eventoId }
        : { horarioPlanificadoId: entrenamiento.horarioPlanificadoId, fecha: entrenamiento.fecha }
      const respuesta = await fetch('/api/deportistas/asistencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...objetivo, estado, motivo, deportistaId }),
      })
      const datos = await respuesta.json()

      if (!respuesta.ok) {
        setError(datos.error ?? 'No se ha podido guardar tu respuesta.')
        return
      }

      // refresh-cliente: viene de un `fetch` a un Route Handler; `refresh()` solo funciona dentro de una Server Action
      router.refresh()
      onCerrar()
    } catch {
      setError('No se ha podido guardar tu respuesta.')
    } finally {
      setGuardando(false)
    }
  }

  function cerrar() {
    const hayCambios = hayRespuestaSinGuardar(estado, motivo, entrenamiento.respuestaActual)
    if (hayCambios && !confirm(MENSAJE_CAMBIOS_SIN_GUARDAR)) return
    onCerrar()
  }

  return (
    <Modal onCerrar={cerrar} conCerrar>
      <div className="flex items-start gap-3 pr-8">
        <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-lg border border-line bg-marfil py-2 font-body">
          <span className="text-[10px] font-semibold text-text-secondary">{DIAS_CORTOS[fecha.getDay()]}</span>
          <span className="font-display text-xl font-bold text-ink">{fecha.getDate()}</span>
          <span className="text-[10px] font-semibold text-text-secondary">{MESES_CORTOS[fecha.getMonth()]}</span>
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="font-body text-base font-bold text-ink">
            {entrenamiento.esPuntual ? 'Entrenamiento puntual' : 'Entrenamiento'}
          </h2>
          <p className="mt-0.5 font-body text-sm text-text-secondary">
            {entrenamiento.horaInicio} - {entrenamiento.horaFin}
          </p>
          {lugar && <p className="font-body text-sm text-text-secondary">{lugar}</p>}
        </div>
      </div>

      <StatusBadge label="Entrenamiento" tono="exito" />

      {enlaceMapaEmbebido ? (
        <iframe
          src={enlaceMapaEmbebido}
          title={`Mapa de ${lugar || 'la ubicación del entrenamiento'}`}
          className="mt-4 h-32 w-full rounded-lg border border-line"
          loading="lazy"
        />
      ) : (
        <div className="mt-4 flex h-32 items-center justify-center rounded-lg border border-line bg-marfil" aria-hidden="true">
          <MapPin size={28} strokeWidth={1.5} className="text-club/40" />
        </div>
      )}

      {enlaceMaps && (
        <a
          href={enlaceMaps}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 flex h-11 items-center justify-center gap-1.5 rounded-lg border border-club/30 bg-club/5 font-body text-sm font-medium text-club transition-colors hover:bg-club/10"
        >
          <MapPin size={16} strokeWidth={1.75} aria-hidden="true" />
          Cómo llegar
        </a>
      )}

      <hr className="my-4 border-line" />

      <h3 className="font-body text-sm font-bold text-ink">¿Asistirás?</h3>

      <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="¿Asistirás?">
        <button
          type="button"
          disabled={!puedeResponder}
          onClick={() => setEstado('confirmado')}
          className={`flex h-11 items-center justify-center gap-1.5 rounded-lg font-body text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            estado === 'confirmado' ? 'bg-club text-white' : 'border border-club/30 bg-club/5 text-club hover:bg-club/10'
          }`}
        >
          <Check size={16} strokeWidth={2} aria-hidden="true" />
          Sí asistiré
        </button>
        <button
          type="button"
          disabled={!puedeResponder}
          onClick={() => setEstado('rechazado')}
          className={`flex h-11 items-center justify-center gap-1.5 rounded-lg font-body text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            estado === 'rechazado' ? 'bg-danger text-white' : 'border border-danger/30 bg-danger/5 text-danger hover:bg-danger/10'
          }`}
        >
          <CircleX size={16} strokeWidth={2} aria-hidden="true" />
          No puedo ir
        </button>
      </div>

      {!puedeResponder && (
        <p className="mt-2 font-body text-xs text-text-secondary">
          Todavía no puedes confirmar este entrenamiento.
        </p>
      )}

      <div className="mt-3">
        <FormField label="Motivo (opcional)" htmlFor="motivo-asistencia">
          <textarea
            id="motivo-asistencia"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            disabled={!puedeResponder}
            rows={2}
            placeholder="Escribe un motivo…"
            className="rounded-lg border border-line px-3 py-2 text-sm font-body focus:border-club focus:outline-none disabled:opacity-50"
          />
        </FormField>
      </div>

      {error && <p className="mt-3 font-body text-sm text-danger">{error}</p>}

      <PrimaryButton
        type="button"
        onClick={guardar}
        disabled={!puedeResponder || !estado || guardando}
        className="mt-4 w-full"
      >
        {guardando ? 'Guardando…' : 'Guardar'}
      </PrimaryButton>
    </Modal>
  )
}

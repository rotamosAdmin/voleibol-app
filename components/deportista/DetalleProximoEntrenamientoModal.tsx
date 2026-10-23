'use client'

import { MapPin } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import StatusBadge from '@/components/ui/StatusBadge'
import type { ProximoEntrenamientoDeportista } from '@/lib/deportista/obtenerProximoEntrenamientoDeportista'
import { enlaceComoLlegar, enlaceEmbedMapa } from '@/lib/mapas/enlaceComoLlegar'
import BloqueAsistencia, { useRespuestaAsistencia, type EstadoAsistencia } from './BloqueAsistencia'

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
  const fecha = new Date(`${entrenamiento.fecha}T12:00:00`)
  const lugar = [entrenamiento.pabellonNombre, entrenamiento.canchaNombre].filter(Boolean).join(' · ')
  const enlaceMaps = enlaceComoLlegar(entrenamiento.pabellonDireccion, entrenamiento.pabellonNombre)
  const enlaceMapaEmbebido = enlaceEmbedMapa(entrenamiento.pabellonDireccion, entrenamiento.pabellonNombre)
  const puedeResponder = entrenamiento.eventoId !== null || entrenamiento.horarioPlanificadoId !== null

  const respuesta = useRespuestaAsistencia({
    respuestaActual: entrenamiento.respuestaActual,
    estadoInicial,
    objetivo: !puedeResponder
      ? null
      : entrenamiento.eventoId
        ? { eventoId: entrenamiento.eventoId }
        : { horarioPlanificadoId: entrenamiento.horarioPlanificadoId, fecha: entrenamiento.fecha },
    deportistaId,
    onCerrar,
  })

  return (
    <>
    <Modal etiqueta="Próximo entrenamiento" onCerrar={respuesta.cerrar} conCerrar>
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

      <BloqueAsistencia
        respuesta={respuesta}
        idMotivo="motivo-asistencia"
        deshabilitado={!puedeResponder}
        avisoDespues={
          !puedeResponder && (
            <p className="mt-2 font-body text-xs text-text-secondary">
              Todavía no puedes confirmar este entrenamiento.
            </p>
          )
        }
      />
    </Modal>
    {respuesta.modalConfirmacion}
    </>
  )
}

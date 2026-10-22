'use client'

import { ReactNode, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, CircleX } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import type { ProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import { MENSAJE_CAMBIOS_SIN_GUARDAR, hayRespuestaSinGuardar } from './respuestaSinGuardar'
import CabeceraDetallePartido from './CabeceraDetallePartido'

type EstadoAsistencia = 'confirmado' | 'rechazado'

type DetalleProximoPartidoModalProps = {
  partido: ProximoPartidoDeportista
  estadoInicial?: EstadoAsistencia | null
  onCerrar: () => void
  /** Issue #532: oculta "¿Asistirás?" (toggle + motivo + Guardar) — el entrenador ve el mismo detalle de solo lectura; ese guardado va a `/api/deportistas/asistencia` y no le corresponde. */
  sinAsistencia?: boolean
  /** Feature #580: persona por la que se responde (un hijo, vista Familia) — se envía como `deportistaId` a `/api/deportistas/asistencia`. Sin ella, responde el propio usuario. */
  deportistaId?: string
  /** Feature #546: contenido bajo la cabecera cuando se abre `sinAsistencia` — la convocatoria del entrenador (`ConvocatoriaPartidoEntrenador`). */
  pie?: ReactNode
  /** Feature #807: «Guardar en calendario» en la cabecera (ver `CabeceraDetallePartido#conCalendario`). */
  conCalendario?: boolean
  nombreClub?: string
}

/**
 * Modal de detalle de "Próximo partido" — componente contractual, ver
 * mockup `docs/mockups/components/detalleProximoPartido.png` (issue #436, épica
 * #430). Reutiliza `Modal` (issue #203) sin su `titulo` estándar, mismo
 * criterio que `DetalleProximoEntrenamientoModal` (issue #435).
 *
 * El badge de tipo (mockup: pastilla verde "Liga") y la fila "Tipo" de
 * "Información del partido" reutilizan `tipoLiga`/`claseTipoLiga` de
 * `lib/clasificacionEquipos.ts` en vez del texto literal del mockup — mismo
 * criterio ya fijado por el usuario para `BloqueProximosPartidos` (issue
 * #382, docs/pantallas/resumen.md): "Liga" no es una distinción que exista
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
 *
 * Feature #587: todo lo anterior a "¿Asistirás?" vive en
 * `CabeceraDetallePartido`, compartido con `/entrenador/partido/[id]`.
 *
 * Feature #546 (sin mockup): con convocatoria generada, "¿Asistirás?" lleva
 * a la derecha `StatusBadge` "En convocatoria" (verde) o "Fuera de
 * convocatoria" (rojo); fuera, el toggle, el motivo y "Guardar" se
 * deshabilitan (el servidor también lo rechaza). Sin convocatoria, nada
 * cambia.
 *
 * Bugfix #686: "Guardar" con éxito refresca la página (la tarjeta muestra
 * la respuesta nueva) y cierra el modal; cerrarlo (clic fuera o Escape) con
 * una respuesta distinta de la guardada pide confirmación
 * (`respuestaSinGuardar.ts`). Con `sinAsistencia` no hay nada que guardar.
 */
export default function DetalleProximoPartidoModal({
  partido,
  estadoInicial = null,
  onCerrar,
  sinAsistencia,
  deportistaId,
  pie,
  conCalendario,
  nombreClub,
}: DetalleProximoPartidoModalProps) {
  const fueraDeConvocatoria = partido.convocatoria === 'fuera_convocatoria'
  const [estado, setEstado] = useState<EstadoAsistencia | null>(estadoInicial ?? partido.respuestaActual?.estado ?? null)
  const [motivo, setMotivo] = useState(partido.respuestaActual?.motivo ?? '')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  async function guardar() {
    if (!estado) return

    setGuardando(true)
    setError(null)

    try {
      const respuesta = await fetch('/api/deportistas/asistencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventoId: partido.eventoId, estado, motivo, deportistaId }),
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
    const hayCambios = hayRespuestaSinGuardar(estado, motivo, partido.respuestaActual)
    if (!sinAsistencia && hayCambios && !confirm(MENSAJE_CAMBIOS_SIN_GUARDAR)) return
    onCerrar()
  }

  return (
    <Modal onCerrar={cerrar} conCerrar>
      <CabeceraDetallePartido partido={partido} huecoCerrar conCalendario={conCalendario} nombreClub={nombreClub} />

      {sinAsistencia && pie}

      {!sinAsistencia && (
        <>
          <hr className="my-4 border-line" />

          <div className="flex items-center justify-between gap-3">
            <h3 className="font-body text-sm font-bold text-ink">¿Asistirás?</h3>
            {partido.convocatoria && (
              <StatusBadge
                label={partido.convocatoria === 'en_convocatoria' ? 'En convocatoria' : 'Fuera de convocatoria'}
                tono={partido.convocatoria === 'en_convocatoria' ? 'exito' : 'error'}
              />
            )}
          </div>

          {fueraDeConvocatoria && (
            <p className="mt-2 font-body text-sm text-text-secondary">
              El entrenador no te ha incluido en la convocatoria de este partido.
            </p>
          )}

          <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="¿Asistirás?">
            <button
              type="button"
              onClick={() => setEstado('confirmado')}
              disabled={fueraDeConvocatoria}
              className={`flex h-11 items-center justify-center gap-1.5 rounded-lg font-body text-sm font-medium transition-colors ${
                estado === 'confirmado' ? 'bg-club text-white' : 'border border-club/30 bg-club/5 text-club hover:bg-club/10'
              } disabled:cursor-not-allowed disabled:opacity-50`}
            >
              <Check size={16} strokeWidth={2} aria-hidden="true" />
              Sí asistiré
            </button>
            <button
              type="button"
              onClick={() => setEstado('rechazado')}
              disabled={fueraDeConvocatoria}
              className={`flex h-11 items-center justify-center gap-1.5 rounded-lg font-body text-sm font-medium transition-colors ${
                estado === 'rechazado' ? 'bg-danger text-white' : 'border border-danger/30 bg-danger/5 text-danger hover:bg-danger/10'
              } disabled:cursor-not-allowed disabled:opacity-50`}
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
                disabled={fueraDeConvocatoria}
                rows={2}
                placeholder="Escribe un motivo…"
                className="rounded-lg border border-line px-3 py-2 text-sm font-body focus:border-club focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
              />
            </FormField>
          </div>

          {error && <p className="mt-3 font-body text-sm text-danger">{error}</p>}

          <PrimaryButton type="button" onClick={guardar} disabled={!estado || guardando || fueraDeConvocatoria} className="mt-4 w-full">
            {guardando ? 'Guardando…' : 'Guardar'}
          </PrimaryButton>
        </>
      )}
    </Modal>
  )
}

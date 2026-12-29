'use client'

import { ReactNode } from 'react'
import Modal from '@/components/ui/Modal'
import StatusBadge from '@/components/ui/StatusBadge'
import AccionesMarcador from '@/components/partidos/AccionesMarcador'
import EnlaceCronologia from '@/components/partidos/EnlaceCronologia'
import type { CamposMarcador } from '@/lib/marcador/resultado'
import type { ProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import BloqueAsistencia, { useRespuestaAsistencia, type EstadoAsistencia } from './BloqueAsistencia'
import CabeceraDetallePartido from './CabeceraDetallePartido'

type DetalleProximoPartidoModalProps = {
  partido: ProximoPartidoDeportista & CamposMarcador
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
 *
 * Feature #1109: bajo los escudos, «Anotar»/«Seguir en directo» del marcador
 * (`AccionesMarcador`), si le corresponden a quien mira.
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
  const respuesta = useRespuestaAsistencia({
    respuestaActual: partido.respuestaActual,
    estadoInicial,
    objetivo: { eventoId: partido.eventoId },
    deportistaId,
    onCerrar,
    sinConfirmarCambios: sinAsistencia,
  })

  return (
    <>
    <Modal etiqueta="Próximo partido" onCerrar={respuesta.cerrar} conCerrar>
      <CabeceraDetallePartido
        partido={partido}
        huecoCerrar
        conCalendario={conCalendario}
        nombreClub={nombreClub}
        acciones={
          <>
            <AccionesMarcador partido={partido} className="mt-3" />
            {/* Feature #1110: lo que se anotó de un partido que se dejó a medias. */}
            {partido.conCronologia && (
              <div className="mt-1 flex justify-center">
                <EnlaceCronologia partidoId={partido.id} />
              </div>
            )}
          </>
        }
      />

      {sinAsistencia && pie}

      {!sinAsistencia && (
        <>
          <hr className="my-4 border-line" />

          <BloqueAsistencia
            respuesta={respuesta}
            idMotivo="motivo-asistencia-partido"
            deshabilitado={fueraDeConvocatoria}
            insignia={
              partido.convocatoria && (
                <StatusBadge
                  label={partido.convocatoria === 'en_convocatoria' ? 'En convocatoria' : 'Fuera de convocatoria'}
                  tono={partido.convocatoria === 'en_convocatoria' ? 'exito' : 'error'}
                />
              )
            }
            avisoAntes={
              fueraDeConvocatoria && (
                <p className="mt-2 font-body text-sm text-text-secondary">
                  El entrenador no te ha incluido en la convocatoria de este partido.
                </p>
              )
            }
          />
        </>
      )}
    </Modal>
    {respuesta.modalConfirmacion}
    </>
  )
}

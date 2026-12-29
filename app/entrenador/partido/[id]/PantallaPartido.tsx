'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Square } from 'lucide-react'
import { ETIQUETA_ESTADO_PARTIDO, TONO_ESTADO_PARTIDO } from '@/lib/estadosPartido'
import CabeceraDetallePartido, { type PartidoCabeceraDetalle } from '@/components/deportista/CabeceraDetallePartido'
import StatusBadge from '@/components/ui/StatusBadge'
import CounterField from '@/components/ui/CounterField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import ChecklistCierreModal from '@/components/pabellones/ChecklistCierreModal'
import MarcadorPartido from '@/components/deportista/MarcadorPartido'
import AccionesMarcador from '@/components/partidos/AccionesMarcador'
import EnlaceCronologia from '@/components/partidos/EnlaceCronologia'
import RecogidaMarcador from '@/components/partidos/RecogidaMarcador'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import type { CamposMarcador } from '@/lib/marcador/resultado'
import AccionesPartidoEntrenador, { type ReasignacionPartido } from '@/components/entrenador/AccionesPartidoEntrenador'
import { puedeGuardarEnCalendario } from '@/lib/partidos/eventoCalendario'
import { cerrarPartidoMaterial } from '@/app/entrenador/cierre-pabellon/actions'
import { actualizarBalonesEntregados, actualizarDevolucionBalones } from './actions'

type Partido = {
  id: string
  estado: string
  esLocal: boolean
  balonesEntregados: number | null
  todosDevueltos: boolean | null
  balonesNoDevueltos: number
  /** Feature #450: el entrenador ya lo ha cerrado para la gestión del material (`cierre_material_en`), distinto de que la federación lo dé por finalizado. */
  cierreMaterial: boolean
  /** Feature #587: balones disponibles en todo el pabellón (`balones_disponibles_pabellon()`) — valor de "Balones entregados" mientras nadie lo toque. `null` si es visitante. */
  balonesPabellon: number | null
  entrenadorAsignadoId: string | null
  entrenadorAsignadoNombre: string | null
  /** `partidos.entrenador_real_id` — `null` = lo lleva el asignado (sin reasignar). */
  entrenadorRealId: string | null
  entrenadorRealNombre: string | null
  cabecera: PartidoCabeceraDetalle
  /** Feature #1110: lo que dejó el marcador en directo. */
  marcador?: CamposMarcador & Pick<PartidoCalendarioDeportista, 'setsFavor' | 'setsContra' | 'detalleSets'>
}

type PantallaPartidoProps = {
  partido: Partido
  entrenadores: { id: string; nombre: string }[]
  usuarioId: string
  /** Admin o principal/segundo del equipo: siguen pudiendo entrar aunque reasignen el partido a un tercero. */
  accesoPermanente: boolean
  esAdmin: boolean
  /** Feature #807: para la descripción del evento de «Guardar en calendario». */
  nombreClub?: string
}

/**
 * Detalle del partido de un entrenador (issue #347; rediseñado en la
 * feature #587). Arriba, la misma composición que ve un deportista
 * (`CabeceraDetallePartido`, extraída de `DetalleProximoPartidoModal`) más
 * el estado del partido, sin "¿Asistirás?" ("Me encargo yo" va en la
 * feature #597). Debajo, quién lo lleva, los balones del club si se juega
 * como local y las acciones Reasignar / Aplazamiento / Incidencia.
 *
 * Reasignar funciona igual que en `PantallaSesion`: el partido sigue
 * visible para el asignado con "Sustituido por", y "Deshacer reasignación"
 * lo devuelve al asignado. Los balones solo los edita quien lo lleva ahora
 * (o el admin); "Balones entregados" arranca con el total del pabellón
 * (los partidos se juegan a cancha completa) hasta que alguien lo toque.
 */
export default function PantallaPartido({ partido, entrenadores, usuarioId, accesoPermanente, esAdmin, nombreClub }: PantallaPartidoProps) {
  const router = useRouter()

  const [estado, setEstado] = useState(partido.estado)
  const [balonesEntregados, setBalonesEntregados] = useState(partido.balonesEntregados ?? partido.balonesPabellon ?? 0)
  const [todosDevueltos, setTodosDevueltos] = useState(partido.todosDevueltos ?? true)
  const [balonesNoDevueltos, setBalonesNoDevueltos] = useState(partido.balonesNoDevueltos)
  const [error, setError] = useState<string | null>(null)
  const [cerradoMaterial, setCerradoMaterial] = useState(partido.cierreMaterial)
  const [cerrando, setCerrando] = useState(false)
  const [mostrarChecklist, setMostrarChecklist] = useState(false)

  // --- Reasignación ---
  const [entrenadorRealId, setEntrenadorRealId] = useState(partido.entrenadorRealId)
  const [nombreEntrenadorReal, setNombreEntrenadorReal] = useState(partido.entrenadorRealNombre)

  const { marcador } = partido
  const cancelado = estado === 'cancelado'
  const aplazado = estado === 'aplazado'
  const sustituido = entrenadorRealId !== null
  const responsableId = entrenadorRealId ?? partido.entrenadorAsignadoId
  const puedeEditarBalones = esAdmin || responsableId === usuarioId
  const balonesBloqueados = cancelado || aplazado || !puedeEditarBalones

  function cambiarBalonesEntregados(delta: number) {
    const nuevo = Math.max(0, balonesEntregados + delta)
    setBalonesEntregados(nuevo)
    actualizarBalonesEntregados(partido.id, nuevo).then((resultado) => {
      if (!resultado.ok) setError(resultado.error)
      else setError(null)
    })
  }

  function guardarDevolucion(nuevoTodosDevueltos: boolean, nuevoBalonesNoDevueltos: number) {
    setTodosDevueltos(nuevoTodosDevueltos)
    setBalonesNoDevueltos(nuevoBalonesNoDevueltos)
    actualizarDevolucionBalones(partido.id, nuevoTodosDevueltos, nuevoBalonesNoDevueltos).then((resultado) => {
      if (!resultado.ok) setError(resultado.error)
      else setError(null)
    })
  }

  // Feature #450: «Finalizar partido» cierra el partido para el material. Si
  // es lo último del día en un pabellón con checklist, la pide antes.
  async function finalizarPartido() {
    setCerrando(true)
    setError(null)
    const resultado = await cerrarPartidoMaterial(partido.id)
    setCerrando(false)
    if (resultado.ok) {
      setCerradoMaterial(true)
    } else if (resultado.requiereChecklist) {
      setMostrarChecklist(true)
    } else {
      setError(resultado.error)
    }
  }

  function alCerrarConChecklist() {
    setMostrarChecklist(false)
    setCerradoMaterial(true)
  }

  function cambiarBalonesNoDevueltos(delta: number) {
    const nuevo = Math.min(balonesEntregados, Math.max(0, balonesNoDevueltos + delta))
    guardarDevolucion(false, nuevo)
  }

  // Feature #599: Reasignar/Aplazamiento/Incidencia viven en
  // `AccionesPartidoEntrenador` (compartido con el detalle de un partido
  // visitante en Hoy); aquí solo se decide qué pasa tras reasignar. Mismo
  // criterio que PantallaSesion: si quien reasigna deja de tener acceso al
  // partido (un tercero que lo cede), vuelve al inicio.
  function alReasignar({ elegidoId, entrenadorRealId: nuevoRealId, entrenadorRealNombre }: ReasignacionPartido) {
    const sigueTeniendoAcceso =
      accesoPermanente || usuarioId === partido.entrenadorAsignadoId || (elegidoId !== null && usuarioId === elegidoId)
    if (!sigueTeniendoAcceso) {
      router.push('/entrenador')
      // refresh-cliente: va con `router.push` al salir de la pantalla: recargar desde la acción volvería a pintar una ficha a la que ya no se accede
      router.refresh()
      return
    }
    setEntrenadorRealId(nuevoRealId)
    setNombreEntrenadorReal(entrenadorRealNombre)
  }

  const badge = { texto: ETIQUETA_ESTADO_PARTIDO[estado] ?? estado, tono: TONO_ESTADO_PARTIDO[estado] ?? 'neutral' }

  // Mismo texto que la cabecera de PantallaSesion.
  const entrenadorEtiqueta =
    sustituido && nombreEntrenadorReal
      ? `Sustituido por: ${nombreEntrenadorReal}`
      : `Entrenador principal: ${partido.entrenadorAsignadoNombre ?? '—'}`

  return (
    <div className="px-4 py-8 md:py-12">
      <div className="mx-auto max-w-2xl">
        <Link
          href="/entrenador/partido"
          className="mb-4 inline-flex items-center gap-1.5 font-body text-sm font-medium text-club hover:underline"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Volver a Partidos
        </Link>

        <div className="rounded-lg border border-line bg-surface p-6">
          <CabeceraDetallePartido
            partido={partido.cabecera}
            estadoBadge={<StatusBadge label={badge.texto} tono={badge.tono} solido />}
            sinComoLlegar={cancelado}
            conCalendario={puedeGuardarEnCalendario({ ...partido.cabecera, estado })}
            nombreClub={nombreClub}
            acciones={
              <>
                <RecogidaMarcador partidos={[{ id: partido.id, marcadorPendiente: marcador?.marcadorPendiente }]} />
                {marcador?.resultadoProvisional && estado !== 'finalizado' && (
                  <div className="mt-3 text-center">
                    <MarcadorPartido partido={marcador} />
                  </div>
                )}
                <AccionesMarcador partido={{ ...partido.cabecera, estado }} className="mt-3" />
                {marcador?.conCronologia && (
                  <div className="mt-1 flex justify-center">
                    <EnlaceCronologia partidoId={partido.id} />
                  </div>
                )}
              </>
            }
          />

          <hr className="my-4 border-line" />

          <p className="font-body text-sm font-medium text-ink">{entrenadorEtiqueta}</p>

          {partido.esLocal && !puedeEditarBalones && !cancelado && !aplazado && (
            <p className="mt-3 rounded-lg border border-line bg-marfil px-3 py-2 font-body text-xs text-text-secondary">
              Este partido lo lleva ahora {nombreEntrenadorReal ?? partido.entrenadorAsignadoNombre ?? 'otra persona'}, así
              que no puedes modificar los balones. Si necesitas hacerlo, reasígnatelo primero con el botón de abajo.
            </p>
          )}

          {partido.esLocal && (
            <>
              <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                <CounterField
                  titulo="Balones entregados"
                  valor={balonesEntregados}
                  onDecrementar={() => cambiarBalonesEntregados(-1)}
                  onIncrementar={() => cambiarBalonesEntregados(1)}
                  disabled={balonesBloqueados}
                  etiquetaDecrementar="Restar balón entregado"
                  etiquetaIncrementar="Sumar balón entregado"
                />
                {!todosDevueltos && (
                  <CounterField
                    titulo="Balones no devueltos"
                    valor={balonesNoDevueltos}
                    onDecrementar={() => cambiarBalonesNoDevueltos(-1)}
                    onIncrementar={() => cambiarBalonesNoDevueltos(1)}
                    disabled={balonesBloqueados}
                    etiquetaDecrementar="Restar balón no devuelto"
                    etiquetaIncrementar="Sumar balón no devuelto"
                  />
                )}
              </div>

              <label className="mt-4 flex items-center gap-2 font-body text-sm text-ink">
                <input
                  type="checkbox"
                  checked={todosDevueltos}
                  disabled={balonesBloqueados}
                  onChange={(e) => guardarDevolucion(e.target.checked, 0)}
                  className="rounded border-line"
                />
                Todos los balones han sido devueltos
              </label>

              <PrimaryButton
                type="button"
                onClick={finalizarPartido}
                disabled={cerradoMaterial || cerrando || balonesBloqueados}
                className="mt-6 flex w-full items-center justify-center gap-2"
              >
                <Square size={18} className="fill-current" aria-hidden="true" />
                {cerradoMaterial ? 'Partido finalizado' : cerrando ? 'Guardando…' : 'Finalizar partido'}
              </PrimaryButton>
            </>
          )}

          <hr className="my-6 border-t border-line" />

          {error && <p className="mb-3 font-body text-sm text-danger">{error}</p>}

          <AccionesPartidoEntrenador
            partidoId={partido.id}
            estado={estado}
            entrenadorAsignadoId={partido.entrenadorAsignadoId}
            entrenadorRealId={entrenadorRealId}
            entrenadores={entrenadores}
            onReasignado={alReasignar}
            onAplazamientoSolicitado={() => setEstado('solicitud_aplazamiento')}
          />
        </div>

        {mostrarChecklist && (
          <ChecklistCierreModal
            objetivo={{ tipo: 'partido', id: partido.id }}
            onCerrar={() => setMostrarChecklist(false)}
            onCompletado={alCerrarConChecklist}
            onReasignado={alCerrarConChecklist}
          />
        )}
      </div>
    </div>
  )
}

'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Clock } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { useConfirmacion } from '@/components/ui/ModalConfirmacion'
import {
  cambiarEstadoPartidoLiga,
  finalizarPartidoLiga,
  finalizarSetLiga,
  guardarMarcadorLiga,
  noPresentadoLiga,
  type ResultadoPartidoLiga,
} from '@/app/arbitro/actions'
import type { PartidoLigaVista } from '@/lib/ligas/partidosLigaVista'
import {
  avisoCambioPuntos,
  contarSets,
  errorDeReglasDelSet,
  partidoDecidido,
  setsTerminados,
  validarMarcadorFinal,
  type EquipoLiga,
  type OrigenCambioPuntos,
  type SetLiga,
} from '@/lib/ligas/resultadoPartidoLiga'
import AvisoPuntosIrregulares from './AvisoPuntosIrregulares'
import DetallePartidoLiga from './DetallePartidoLiga'
import MarcadorSetEnCurso from './MarcadorSetEnCurso'
import ModalActaPartidoLiga from './ModalActaPartidoLiga'
import ResumenFinalizarPartidoLiga from './ResumenFinalizarPartidoLiga'
import PanelNoPresentadoLiga from './PanelNoPresentadoLiga'
import { useMarcadorArbitro } from './useMarcadorArbitro'
import { horaEnZona } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

type Vista = 'detalle' | 'set' | 'resumen'

/**
 * Partido de liga del árbitro (features #831 y #876, mockup
 * `docs/mockups/league/Referee_Match_Detail_Mobile.png`): un flujo guiado en
 * tres pasos. Detalle (equipos, marcador, tabla de sets, «Iniciar partido»),
 * set en curso (puntos del set, «Finalizar set» con las reglas de la edición y
 * «Terminar partido» cuando ya hay ganador) y resumen («¿Finalizar
 * partido?», con «Confirmar»). Lo usan el área del árbitro (`/arbitro`) y el
 * organizador. Un finalizado no cambia al abrirlo: solo el administrador
 * (`puedeCorregir`, feature #1019) lo corrige, tras confirmarlo, volviendo
 * antes a «en curso» (queda anotado en el acta). Un no presentado solo lo resuelve el organizador
 * (`puedeAnular`): anular el partido (no puntúa y el cruce queda libre) o
 * darle 0-2 al ausente. Los datos llegan del servidor; cada cambio de estado
 * refresca la página y el padre vuelve a montar este modal con el partido al
 * día. El marcador punto a punto se guarda en cada toque, sin refrescar.
 */
export default function ModalResultadoPartidoLiga({
  partido,
  puedeAnular,
  puedeCorregir = false,
  onCerrar,
}: {
  partido: PartidoLigaVista
  puedeAnular: boolean
  /** Corregir un partido finalizado: solo el administrador (`corregirPartidoFinalizadoLiga`). */
  puedeCorregir?: boolean
  onCerrar: () => void
}) {
  const zona = useZonaClub()
  const router = useRouter()
  const { reglas, estado } = partido
  const [vista, setVista] = useState<Vista>(estado === 'en_curso' ? 'set' : 'detalle')
  // En curso siempre hay un set abierto (empezar el partido abre el 1); la lista vacía solo se ve fuera de «en curso».
  const [sets, setSets] = useState<SetLiga[]>(() => (partido.sets.length > 0 ? partido.sets : estado === 'en_curso' ? [{ local: 0, visitante: 0 }] : []))
  const [indice, setIndice] = useState(Math.max(0, sets.length - 1))
  // El servidor confirma que con el último set ya hay ganador (o ya lo había al reabrir un partido).
  const [decididoPorServidor, setDecididoPorServidor] = useState(() => partidoDecidido(reglas, partido.sets))
  const [finResumen, setFinResumen] = useState<string>(() => new Date().toISOString())
  const [verDetalles, setVerDetalles] = useState(false)
  const [verActa, setVerActa] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [noPresentado, setNoPresentado] = useState(false)
  // Aviso de puntos irregulares pendiente de aceptar (feature #876) y sets cuyos puntos irregulares ya aceptó el árbitro.
  const [aviso, setAviso] = useState<{ motivo: string; continuar: () => void } | null>(null)
  const aceptados = useRef<Set<number>>(new Set())
  const [ausente, setAusente] = useState<'local' | 'visitante'>('local')
  const [decision, setDecision] = useState<'anular' | 'derrota'>('anular')
  const { confirmar, modal: modalConfirmacion } = useConfirmacion()
  // Cambio de lado y tiempos muertos (feature #1019).
  const marcador = useMarcadorArbitro(partido.id, partido.tiemposMuertos)

  // Guardado del marcador en cada toque, en orden y de uno en uno: cada paso del + o el − cuenta en el acta.
  const pendiente = useRef<{ sets: SetLiga[]; origen: OrigenCambioPuntos; acepta: boolean }[]>([])
  const guardando = useRef(false)
  const hayCambiosSinRefrescar = useRef(false)

  const { localNombre: local, visitanteNombre: visitante } = partido
  const enCurso = estado === 'en_curso'
  const ultimo = sets.length - 1
  const mostrarTerminar = decididoPorServidor && partidoDecidido(reglas, sets)
  const ganados = contarSets(decididoPorServidor ? sets : setsTerminados(reglas, sets))
  const hayIrregulares = sets.some((set, i) => errorDeReglasDelSet(reglas, i, set) !== null)

  async function ejecutar(accion: () => Promise<ResultadoPartidoLiga>) {
    if (ocupado) return
    setOcupado(true)
    setError(null)
    const resultado = await accion()
    setOcupado(false)
    if (!resultado.ok) {
      setError(resultado.error)
    }
  }

  async function vaciarCola() {
    if (guardando.current) return
    guardando.current = true
    for (let siguiente = pendiente.current.shift(); siguiente; siguiente = pendiente.current.shift()) {
      const resultado = await guardarMarcadorLiga(partido.id, siguiente.sets, siguiente.origen, siguiente.acepta)
      setError(resultado.ok ? null : resultado.error)
    }
    guardando.current = false
  }

  function cambiarMarcador(nuevos: SetLiga[], origen: OrigenCambioPuntos) {
    // Puntos irregulares: antes de anotarlos, el árbitro tiene que aceptar el aviso (una vez por set).
    const motivo = aceptados.current.has(indice) ? null : avisoCambioPuntos(reglas, indice, sets[indice] ?? { local: 0, visitante: 0 }, nuevos[indice], origen)
    if (motivo) {
      setAviso({
        motivo,
        continuar: () => {
          aceptados.current.add(indice)
          setAviso(null)
          aplicarMarcador(nuevos, origen)
        },
      })
      return
    }
    aplicarMarcador(nuevos, origen)
  }

  function aplicarMarcador(nuevos: SetLiga[], origen: OrigenCambioPuntos) {
    setSets(nuevos)
    hayCambiosSinRefrescar.current = true
    // Al teclear, lo que aún no se ha enviado se sustituye: solo importa el último valor escrito.
    const ultimo = pendiente.current.at(-1)
    const acepta = aceptados.current.has(indice)
    if (origen === 'manual' && ultimo?.origen === 'manual') pendiente.current[pendiente.current.length - 1] = { sets: nuevos, origen, acepta }
    else pendiente.current.push({ sets: nuevos, origen, acepta })
    void vaciarCola()
  }

  function pedirFinalizarSet() {
    // Terminar un set que no cumple las reglas (22-20 en un set a 25) también es irregular.
    // Un empate no es irregular, es un error: lo dice el servidor sin aviso.
    const set = sets[ultimo]
    const motivo = aceptados.current.has(ultimo) || set.local === set.visitante ? null : errorDeReglasDelSet(reglas, ultimo, set)
    if (!motivo) {
      void finalizarSet()
      return
    }
    setAviso({
      motivo,
      continuar: () => {
        aceptados.current.add(ultimo)
        setAviso(null)
        void finalizarSet()
      },
    })
  }

  async function finalizarSet() {
    if (ocupado) return
    setOcupado(true)
    setError(null)
    const resultado = await finalizarSetLiga(partido.id, sets, hayIrregulares)
    setOcupado(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    hayCambiosSinRefrescar.current = false
    if (resultado.decidido) setDecididoPorServidor(true)
    else {
      // Se abre el siguiente set a 0-0; al refrescar el padre vuelve a montar este modal con él.
      const siguiente = [...sets, { local: 0, visitante: 0 }]
      setSets(siguiente)
      setIndice(siguiente.length - 1)
    }
  }

  function irAlResumen() {
    setError(null)
    setFinResumen(new Date().toISOString())
    setVista('resumen')
  }

  function pedirResumen() {
    // Con el aviso aceptado solo quedan los errores duros (empates, un ganador que falta).
    const validacion = validarMarcadorFinal(reglas, sets, true)
    if (!validacion.ok) {
      setError(validacion.error)
      return
    }
    const motivo = sets.map((set, i) => (aceptados.current.has(i) ? null : errorDeReglasDelSet(reglas, i, set))).find((m) => m !== null)
    if (!motivo) {
      irAlResumen()
      return
    }
    setAviso({
      motivo,
      continuar: () => {
        sets.forEach((_, i) => aceptados.current.add(i))
        setAviso(null)
        irAlResumen()
      },
    })
  }

  async function tiempoMuerto(equipo: EquipoLiga, accion: 'marcar' | 'quitar') {
    if (ocupado) return
    setOcupado(true)
    setError(null)
    const fallo = await marcador.cambiarTiempoMuerto(indice + 1, equipo, accion)
    setOcupado(false)
    setError(fallo)
    if (!fallo) hayCambiosSinRefrescar.current = true
  }

  async function corregirFinalizado() {
    const acepta = await confirmar({
      titulo: 'Corregir resultado',
      mensaje:
        'El partido está finalizado. Si lo corriges, vuelve a «en curso», su resultado puede cambiar la clasificación y la corrección queda anotada en el acta.\n\n¿Seguro que quieres corregirlo?',
      accion: 'Corregir',
    })
    if (acepta) await ejecutar(() => cambiarEstadoPartidoLiga(partido.id, 'en_curso'))
  }

  function cerrar() {
    // refresh-cliente: recarga diferida: `guardarMarcadorLiga` no recarga con cada punto, el modal lo hace al cerrarse
    if (hayCambiosSinRefrescar.current) router.refresh()
    onCerrar()
  }

  const titulo = partido.ligaNombre
  const cabeceraPartido = (
    <p className="font-body text-sm text-text-secondary">
      <span className="font-semibold text-ink">Jornada {partido.jornadaNumero}</span> · {partido.canchaNombre}
    </p>
  )

  const panelNoPresentado = noPresentado && (
    <PanelNoPresentadoLiga
      local={local}
      visitante={visitante}
      puntosSet={reglas.puntosSet}
      ausente={ausente}
      decision={decision}
      ocupado={ocupado}
      onAusente={setAusente}
      onDecision={setDecision}
      onCancelar={() => setNoPresentado(false)}
      onConfirmar={() => ejecutar(() => noPresentadoLiga(partido.id, ausente, decision))}
    />
  )

  const mensajeError = error && (
    <p role="alert" className="font-body text-sm text-danger">
      {error}
    </p>
  )

  const botonNoPresentado =
    puedeAnular && !noPresentado && (estado === 'pendiente' || estado === 'en_curso') ? (
      <SecondaryButton type="button" disabled={ocupado} onClick={() => setNoPresentado(true)}>
        No presentado
      </SecondaryButton>
    ) : null

  if (vista === 'resumen') {
    return (
      <Modal titulo={titulo} onCerrar={cerrar} ancho="md" conCerrar>
        <div className="pr-8">
          <ResumenFinalizarPartidoLiga
            inicioEn={partido.inicioEn}
            finEn={finResumen}
            local={{ nombre: local, escudoUrl: partido.localEscudoUrl, sets: ganados.setsLocal }}
            visitante={{ nombre: visitante, escudoUrl: partido.visitanteEscudoUrl, sets: ganados.setsVisitante }}
            ocupado={ocupado}
            error={error}
            onConfirmar={() => ejecutar(() => finalizarPartidoLiga(partido.id, sets, hayIrregulares))}
            onCancelar={() => {
              setError(null)
              setVista('set')
            }}
          />
        </div>
      </Modal>
    )
  }

  if (vista === 'set' && enCurso) {
    return (
      <Modal titulo={titulo} onCerrar={cerrar} ancho="md" conCerrar>
        {/* Sin pr-8: la X va en la fila del título y el marcador necesita todo el ancho en móvil. */}
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3 rounded-lg bg-club/10 px-3 py-2 font-body text-sm text-club">
            <span className="flex items-center gap-2 font-semibold">
              <span className="h-2.5 w-2.5 rounded-full bg-club" aria-hidden="true" />
              En juego
            </span>
            {partido.inicioEn && <span>Inicio: {horaEnZona(partido.inicioEn, zona)}</span>}
          </div>
          {cabeceraPartido}

          <MarcadorSetEnCurso
            local={{ nombre: local, escudoUrl: partido.localEscudoUrl }}
            visitante={{ nombre: visitante, escudoUrl: partido.visitanteEscudoUrl }}
            sets={sets}
            indice={indice}
            totalSets={reglas.setsPartido}
            ganados={ganados}
            deshabilitado={ocupado}
            invertido={marcador.invertido}
            tiemposMuertos={marcador.tiemposMuertosDelSet(indice + 1)}
            maximoTiemposMuertos={reglas.tiemposMuertosSet}
            onIndice={setIndice}
            onCambiar={cambiarMarcador}
            onInvertir={marcador.invertirLados}
            onTiempoMuerto={(equipo, accion) => void tiempoMuerto(equipo, accion)}
          />

          {mensajeError}
          {panelNoPresentado}

          <div className="flex flex-col gap-2">
            {mostrarTerminar ? (
              <PrimaryButton type="button" tono="accion" disabled={ocupado} onClick={pedirResumen}>
                Terminar partido
              </PrimaryButton>
            ) : (
              <PrimaryButton type="button" disabled={ocupado || indice !== ultimo} onClick={pedirFinalizarSet}>
                Finalizar set
              </PrimaryButton>
            )}
            {!mostrarTerminar && (
              <SecondaryButton type="button" disabled={ocupado} onClick={pedirResumen} className="flex items-center justify-center gap-2">
                <Clock size={18} strokeWidth={1.75} aria-hidden="true" />
                Finalizar partido
              </SecondaryButton>
            )}
            {botonNoPresentado}
          </div>
        </div>
        {aviso && <AvisoPuntosIrregulares motivo={aviso.motivo} onContinuar={aviso.continuar} onCancelar={() => setAviso(null)} />}
      </Modal>
    )
  }

  // Detalle: pendiente, finalizado o anulado.
  return (
    <>
      <Modal titulo={titulo} onCerrar={cerrar} ancho="md" conCerrar>
        <DetallePartidoLiga
          partido={partido}
          zona={zona}
          puedeAnular={puedeAnular}
          puedeCorregir={puedeCorregir}
          ocupado={ocupado}
          verDetalles={verDetalles}
          cabecera={cabeceraPartido}
          mensajeError={mensajeError}
          panelNoPresentado={panelNoPresentado}
          botonNoPresentado={botonNoPresentado}
          onAlternarDetalles={() => setVerDetalles((v) => !v)}
          onVerActa={() => setVerActa(true)}
          onCambiarEstado={(nuevo) => ejecutar(() => cambiarEstadoPartidoLiga(partido.id, nuevo))}
          onCorregir={() => void corregirFinalizado()}
        />
      </Modal>
      {modalConfirmacion}
      {verActa && <ModalActaPartidoLiga partido={partido} onCerrar={() => setVerActa(false)} />}
    </>
  )
}

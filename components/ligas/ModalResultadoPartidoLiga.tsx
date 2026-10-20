'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Clock } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import {
  cambiarEstadoPartidoLiga,
  finalizarPartidoLiga,
  finalizarSetLiga,
  guardarMarcadorLiga,
  noPresentadoLiga,
  type ResultadoPartidoLiga,
} from '@/app/arbitro/actions'
import type { PartidoLigaVista } from '@/lib/ligas/resultadosLigaDb'
import {
  ETIQUETA_ESTADO_PARTIDO_LIGA,
  TONO_ESTADO_PARTIDO_LIGA,
  avisoCambioPuntos,
  contarSets,
  errorDeReglasDelSet,
  partidoDecidido,
  setsTerminados,
  validarMarcadorFinal,
  type OrigenCambioPuntos,
  type SetLiga,
} from '@/lib/ligas/resultadoPartidoLiga'
import AvisoPuntosIrregulares from './AvisoPuntosIrregulares'
import EscudoPartidoLiga from './EscudoPartidoLiga'
import MarcadorSetEnCurso from './MarcadorSetEnCurso'
import ModalActaPartidoLiga from './ModalActaPartidoLiga'
import ResumenFinalizarPartidoLiga from './ResumenFinalizarPartidoLiga'
import TablaSetsLiga from './TablaSetsLiga'
import { horaEnZona, diaHora } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

type Vista = 'detalle' | 'set' | 'resumen'

/**
 * Partido de liga del árbitro (features #831 y #876, mockup
 * `docs/mockups/league/Referee_Match_Detail_Mobile.png`): un flujo guiado en
 * tres pasos. Detalle (equipos, marcador, tabla de sets, «Iniciar partido»),
 * set en curso (puntos del set, «Finalizar set» con las reglas de la edición y
 * «Terminar partido» cuando ya hay ganador) y resumen («¿Finalizar
 * partido?», con «Confirmar»). Lo usan el área del árbitro (`/arbitro`) y el
 * organizador. Un finalizado se corrige volviendo antes a «en curso» (queda
 * anotado en el acta). Un no presentado solo lo resuelve el organizador
 * (`puedeAnular`): anular el partido (no puntúa y el cruce queda libre) o
 * darle 0-2 al ausente. Los datos llegan del servidor; cada cambio de estado
 * refresca la página y el padre vuelve a montar este modal con el partido al
 * día. El marcador punto a punto se guarda en cada toque, sin refrescar.
 */
export default function ModalResultadoPartidoLiga({
  partido,
  puedeAnular,
  onCerrar,
}: {
  partido: PartidoLigaVista
  puedeAnular: boolean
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
  const ausenteNombre = partido.ausenteId === partido.localId ? local : partido.ausenteId === partido.visitanteId ? visitante : null
  const ultimoSet = partido.sets.length > 0 ? partido.sets[partido.sets.length - 1] : null

  async function ejecutar(accion: () => Promise<ResultadoPartidoLiga>) {
    if (ocupado) return
    setOcupado(true)
    setError(null)
    const resultado = await accion()
    setOcupado(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    router.refresh()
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
    router.refresh()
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

  function cerrar() {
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
    <div className="flex flex-col gap-3 rounded-lg border border-line p-3">
      <p className="font-body text-sm font-medium text-ink">¿Quién no se presentó?</p>
      <div className="flex flex-col gap-1">
        {(['local', 'visitante'] as const).map((lado) => (
          <label key={lado} className="flex items-center gap-2 font-body text-sm text-ink">
            <input type="radio" name="ausente" checked={ausente === lado} onChange={() => setAusente(lado)} />
            {lado === 'local' ? local : visitante}
          </label>
        ))}
      </div>
      <p className="font-body text-sm font-medium text-ink">¿Qué se hace con el partido?</p>
      <div className="flex flex-col gap-1">
        <label className="flex items-center gap-2 font-body text-sm text-ink">
          <input type="radio" name="decision" checked={decision === 'anular'} onChange={() => setDecision('anular')} />
          Anular el partido (no puntúa y el cruce queda libre)
        </label>
        <label className="flex items-center gap-2 font-body text-sm text-ink">
          <input type="radio" name="decision" checked={decision === 'derrota'} onChange={() => setDecision('derrota')} />
          Dar el partido 0-2 al ausente ({reglas.puntosSet}-0, {reglas.puntosSet}-0)
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <SecondaryButton type="button" onClick={() => setNoPresentado(false)} disabled={ocupado}>
          Cancelar
        </SecondaryButton>
        <PrimaryButton type="button" tono="peligro" disabled={ocupado} onClick={() => ejecutar(() => noPresentadoLiga(partido.id, ausente, decision))}>
          Confirmar
        </PrimaryButton>
      </div>
    </div>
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
        <div className="flex flex-col gap-4 pr-8">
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
            onIndice={setIndice}
            onCambiar={cambiarMarcador}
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
  const hayMarcador = partido.setsLocal !== null && partido.setsVisitante !== null
  return (
    <>
      <Modal titulo={titulo} onCerrar={cerrar} ancho="md" conCerrar>
        <div className="flex flex-col gap-4 pr-8">
          {cabeceraPartido}

          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-3">
            <div className="flex min-w-0 flex-col items-center gap-1 text-center">
              <EscudoPartidoLiga url={partido.localEscudoUrl} nombre={local} tamano="detalle" />
              <p className="max-w-full truncate font-display text-base font-bold uppercase text-ink">{local}</p>
              <p className="font-display text-4xl font-bold leading-none text-ink">{ultimoSet ? ultimoSet.local : '-'}</p>
              <p className="font-body text-xs text-text-secondary">{hayMarcador ? partido.setsLocal : 0} Sets</p>
            </div>
            <p className="pt-24 font-display text-2xl font-bold text-text-secondary">-</p>
            <div className="flex min-w-0 flex-col items-center gap-1 text-center">
              <EscudoPartidoLiga url={partido.visitanteEscudoUrl} nombre={visitante} tamano="detalle" />
              <p className="max-w-full truncate font-display text-base font-bold uppercase text-ink">{visitante}</p>
              <p className="font-display text-4xl font-bold leading-none text-ink">{ultimoSet ? ultimoSet.visitante : '-'}</p>
              <p className="font-body text-xs text-text-secondary">{hayMarcador ? partido.setsVisitante : 0} Sets</p>
            </div>
          </div>

          <TablaSetsLiga sets={partido.sets} totalSets={reglas.setsPartido} localNombre={local} visitanteNombre={visitante} />

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={ETIQUETA_ESTADO_PARTIDO_LIGA[estado]} tono={TONO_ESTADO_PARTIDO_LIGA[estado]} />
            {ausenteNombre && <span className="font-body text-xs text-text-secondary">No se presentó {ausenteNombre}</span>}
          </div>

          {estado === 'no_jugado' && (
            <p className="font-body text-sm text-text-secondary">Partido anulado: no puntúa y su cruce queda libre para otra jornada.</p>
          )}

          {verDetalles && (
            <dl className="flex flex-col gap-1 rounded-lg border border-line p-3 font-body text-sm text-ink">
              <div>
                <dt className="inline text-text-secondary">Fecha: </dt>
                <dd className="inline">{diaHora(partido.fechaHora, zona)}</dd>
              </div>
              <div>
                <dt className="inline text-text-secondary">Pabellón: </dt>
                <dd className="inline">{partido.pabellonNombre}</dd>
              </div>
              <div>
                <dt className="inline text-text-secondary">Cancha: </dt>
                <dd className="inline">{partido.canchaNombre}</dd>
              </div>
              <div>
                <dt className="inline text-text-secondary">Temporada: </dt>
                <dd className="inline">{partido.temporadaNombre}</dd>
              </div>
            </dl>
          )}

          {mensajeError}
          {panelNoPresentado}

          <div className="flex flex-col gap-2">
            {estado === 'pendiente' && (
              <PrimaryButton type="button" disabled={ocupado} onClick={() => ejecutar(() => cambiarEstadoPartidoLiga(partido.id, 'en_curso'))}>
                Iniciar partido
              </PrimaryButton>
            )}
            {estado === 'finalizado' && (
              <SecondaryButton type="button" disabled={ocupado} onClick={() => ejecutar(() => cambiarEstadoPartidoLiga(partido.id, 'en_curso'))}>
                Corregir resultado
              </SecondaryButton>
            )}
            {estado === 'no_jugado' && puedeAnular && (
              <SecondaryButton type="button" disabled={ocupado} onClick={() => ejecutar(() => cambiarEstadoPartidoLiga(partido.id, 'pendiente'))}>
                Reabrir partido
              </SecondaryButton>
            )}
            {partido.inicioEn && (
              <SecondaryButton type="button" onClick={() => setVerActa(true)}>
                Ver acta
              </SecondaryButton>
            )}
            <SecondaryButton type="button" aria-expanded={verDetalles} onClick={() => setVerDetalles((v) => !v)}>
              {verDetalles ? 'Ocultar detalles' : 'Ver detalles'}
            </SecondaryButton>
            {botonNoPresentado}
          </div>
        </div>
      </Modal>
      {verActa && <ModalActaPartidoLiga partido={partido} onCerrar={() => setVerActa(false)} />}
    </>
  )
}

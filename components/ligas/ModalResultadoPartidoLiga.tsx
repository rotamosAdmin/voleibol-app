'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarDays, LayoutGrid, MapPin } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import {
  cambiarEstadoPartidoLiga,
  finalizarPartidoLiga,
  guardarMarcadorLiga,
  noPresentadoLiga,
  type ResultadoPartidoLiga,
} from '@/app/arbitro/actions'
import type { PartidoLigaVista } from '@/lib/ligas/resultadosLigaDb'
import {
  ETIQUETA_ESTADO_PARTIDO_LIGA,
  TONO_ESTADO_PARTIDO_LIGA,
  objetivoDelSet,
  type SetLiga,
} from '@/lib/ligas/resultadoPartidoLiga'
import EscudoPartidoLiga from './EscudoPartidoLiga'
import { textoFechaHoraPartidoLiga } from './textoPartidoLiga'

const CLASE_PUNTOS =
  'h-11 w-16 rounded-lg border border-line bg-surface px-2 text-center font-display text-lg font-bold text-ink focus:border-club focus:outline-none disabled:bg-marfil'

type FilaSet = { local: string; visitante: string }

function aFilas(sets: readonly SetLiga[]): FilaSet[] {
  return sets.map((s) => ({ local: String(s.local), visitante: String(s.visitante) }))
}

/** Sets escritos, sin las filas vacías del todo, o el error de la fila a medias. */
function leerFilas(filas: readonly FilaSet[]): { ok: true; sets: SetLiga[] } | { ok: false; error: string } {
  const sets: SetLiga[] = []
  for (const [i, fila] of filas.entries()) {
    const local = fila.local.trim()
    const visitante = fila.visitante.trim()
    if (local === '' && visitante === '') continue
    if (!/^\d{1,2}$/.test(local) || !/^\d{1,2}$/.test(visitante)) return { ok: false, error: `Set ${i + 1}: indica los puntos de los dos equipos.` }
    sets.push({ local: Number(local), visitante: Number(visitante) })
  }
  return { ok: true, sets }
}

/**
 * Resultado de un partido de liga (feature #831): empezar el partido, anotar
 * set a set y finalizarlo, con las reglas de la edición. Lo usan el área del
 * árbitro (`/arbitro`) y el organizador. Un finalizado se corrige volviendo
 * antes a «en curso». Un no presentado solo lo resuelve el organizador
 * (`puedeAnular`): anular el partido (no puntúa y el cruce queda libre) o
 * darle 0-2 al ausente. Los datos llegan del servidor; cada acción refresca
 * la página y el padre vuelve a montar este modal con el partido al día.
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
  const router = useRouter()
  const { reglas, estado } = partido
  const [filas, setFilas] = useState<FilaSet[]>(() => (partido.sets.length > 0 ? aFilas(partido.sets) : [{ local: '', visitante: '' }]))
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [noPresentado, setNoPresentado] = useState(false)
  const [ausente, setAusente] = useState<'local' | 'visitante'>('local')
  const [decision, setDecision] = useState<'anular' | 'derrota'>('anular')

  const editable = estado === 'en_curso'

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

  function conSets(accion: (sets: SetLiga[]) => Promise<ResultadoPartidoLiga>) {
    const lectura = leerFilas(filas)
    if (!lectura.ok) {
      setError(lectura.error)
      return
    }
    return ejecutar(() => accion(lectura.sets))
  }

  function cambiarPuntos(indice: number, lado: keyof FilaSet, valor: string) {
    setFilas((actuales) => actuales.map((f, i) => (i === indice ? { ...f, [lado]: valor.replace(/\D/g, '').slice(0, 2) } : f)))
  }

  const { local, visitante } = { local: partido.localNombre, visitante: partido.visitanteNombre }
  const marcador = partido.setsLocal !== null && partido.setsVisitante !== null ? `${partido.setsLocal} - ${partido.setsVisitante}` : null
  const ausenteNombre = partido.ausenteId === partido.localId ? local : partido.ausenteId === partido.visitanteId ? visitante : null

  return (
    <Modal titulo={`${local} - ${visitante}`} onCerrar={onCerrar} ancho="md" conCerrar>
      <div className="flex flex-col gap-4 pr-8">
        <div className="flex flex-col gap-1.5">
          <p className="font-body text-xs text-text-secondary">
            <span className="font-semibold uppercase text-ink">{partido.ligaNombre}</span> · Jornada {partido.jornadaNumero}
          </p>
          <p className="flex items-center gap-1.5 font-body text-sm text-ink">
            <CalendarDays size={16} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
            {textoFechaHoraPartidoLiga(partido.fechaHora)}
          </p>
          <p className="flex items-center gap-1.5 font-body text-sm text-ink">
            <MapPin size={16} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
            Pabellón: {partido.pabellonNombre}
          </p>
          <p className="flex items-center gap-1.5 font-body text-sm text-ink">
            <LayoutGrid size={16} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
            Cancha: {partido.canchaNombre}
          </p>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
          <div className="flex min-w-0 flex-col items-center gap-2 text-center">
            <EscudoPartidoLiga url={partido.localEscudoUrl} nombre={local} tamano="detalle" />
            <p className="font-display text-lg font-bold uppercase leading-tight text-ink">{local}</p>
          </div>
          <p className="rounded-lg bg-marfil px-3 py-1 font-display text-2xl font-bold text-ink">{marcador ?? '-'}</p>
          <div className="flex min-w-0 flex-col items-center gap-2 text-center">
            <EscudoPartidoLiga url={partido.visitanteEscudoUrl} nombre={visitante} tamano="detalle" />
            <p className="font-display text-lg font-bold uppercase leading-tight text-ink">{visitante}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge label={ETIQUETA_ESTADO_PARTIDO_LIGA[estado]} tono={TONO_ESTADO_PARTIDO_LIGA[estado]} />
          {ausenteNombre && <span className="font-body text-xs text-text-secondary">No se presentó {ausenteNombre}</span>}
        </div>

        {(estado === 'en_curso' || estado === 'finalizado') && (
          <fieldset className="flex flex-col gap-2" disabled={!editable || ocupado}>
            <legend className="mb-1 font-body text-sm font-medium text-ink">Sets</legend>
            {filas.map((fila, i) => (
              <div key={i} className="flex items-center gap-3">
                <span className="w-14 font-body text-sm text-text-secondary">Set {i + 1}</span>
                <input
                  inputMode="numeric"
                  aria-label={`Set ${i + 1}, puntos de ${local}`}
                  value={fila.local}
                  onChange={(e) => cambiarPuntos(i, 'local', e.target.value)}
                  className={CLASE_PUNTOS}
                />
                <span className="font-body text-text-secondary">-</span>
                <input
                  inputMode="numeric"
                  aria-label={`Set ${i + 1}, puntos de ${visitante}`}
                  value={fila.visitante}
                  onChange={(e) => cambiarPuntos(i, 'visitante', e.target.value)}
                  className={CLASE_PUNTOS}
                />
                <span className="hidden font-body text-xs text-text-secondary sm:inline">a {objetivoDelSet(reglas, i)}</span>
              </div>
            ))}
            {editable && filas.length < reglas.setsPartido && (
              <SecondaryButton type="button" className="self-start" onClick={() => setFilas([...filas, { local: '', visitante: '' }])}>
                Añadir set
              </SecondaryButton>
            )}
            {editable && (
              <p className="font-body text-xs text-text-secondary">
                Se gana el set al llegar a {reglas.puntosSet} (a {reglas.puntosSetDecisivo} el de desempate) con {reglas.diferenciaMinima} puntos de
                diferencia; gana el partido quien llega a {Math.ceil(reglas.setsPartido / 2)} sets.
              </p>
            )}
          </fieldset>
        )}

        {estado === 'no_jugado' && (
          <p className="font-body text-sm text-text-secondary">
            Partido anulado: no puntúa y su cruce queda libre para otra jornada.
          </p>
        )}

        {noPresentado && (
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
        )}

        {error && (
          <p role="alert" className="font-body text-sm text-danger">
            {error}
          </p>
        )}

        {!noPresentado && (
          <div className="flex flex-wrap justify-end gap-2">
            {puedeAnular && (estado === 'pendiente' || estado === 'en_curso') && (
              <SecondaryButton type="button" disabled={ocupado} onClick={() => setNoPresentado(true)} className="mr-auto">
                No presentado
              </SecondaryButton>
            )}
            {estado === 'pendiente' && (
              <PrimaryButton type="button" disabled={ocupado} onClick={() => ejecutar(() => cambiarEstadoPartidoLiga(partido.id, 'en_curso'))}>
                Empezar partido
              </PrimaryButton>
            )}
            {estado === 'en_curso' && (
              <>
                <SecondaryButton type="button" disabled={ocupado} onClick={() => conSets((sets) => guardarMarcadorLiga(partido.id, sets))}>
                  Guardar marcador
                </SecondaryButton>
                <PrimaryButton type="button" tono="accion" disabled={ocupado} onClick={() => conSets((sets) => finalizarPartidoLiga(partido.id, sets))}>
                  Finalizar partido
                </PrimaryButton>
              </>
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
          </div>
        )}
      </div>
    </Modal>
  )
}

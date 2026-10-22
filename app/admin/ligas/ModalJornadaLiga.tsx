'use client'

import { useMemo, useState } from 'react'
import { Trash2 } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { PabellonLiga, ParticipanteLiga } from '@/lib/ligas/edicionLiga'
import type { PartidoPropuesto } from '@/lib/ligas/generadorJornada'
import { horaDeFranja, validarDatosJornada, validarPartidosJornada } from '@/lib/ligas/jornadasLiga'
import type { AvisoConflicto } from '@/lib/ligas/jornadasLigaDb'
import { confirmarJornadaLiga, proponerJornadaLiga } from './jornadasLigaActions'

const CLASE_CAMPO = 'h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none'

type Faltan = { equipoId: string; faltan: number }

/**
 * Alta de una jornada de liga (feature #830) en dos pasos: 1) fecha, pabellón,
 * hora, duración, partidos por equipo y equipos; 2) propuesta de
 * enfrentamientos generada en el servidor, con «Otra propuesta» y edición a
 * mano (cambiar, quitar, añadir) con la misma validación que el servidor.
 * Nada se guarda hasta «Confirmar jornada».
 */
export default function ModalJornadaLiga({
  edicionId,
  participantes,
  pabellones,
  yaCruzados,
  duracionPorDefecto,
  onConfirmada,
  onCerrar,
}: {
  edicionId: string
  participantes: ParticipanteLiga[]
  pabellones: PabellonLiga[]
  /** Cruces ya jugados o programados en la edición (para validar a mano). */
  yaCruzados: [string, string][]
  duracionPorDefecto: number
  onConfirmada: (avisos: AvisoConflicto[]) => void
  onCerrar: () => void
}) {
  const [fecha, setFecha] = useState('')
  const [pabellonId, setPabellonId] = useState(pabellones[0]?.id ?? '')
  const [horaInicio, setHoraInicio] = useState('10:00')
  const [duracion, setDuracion] = useState(String(duracionPorDefecto))
  const [porEquipo, setPorEquipo] = useState('2')
  const [equipoIds, setEquipoIds] = useState<string[]>(participantes.map((p) => p.id))
  const [partidos, setPartidos] = useState<PartidoPropuesto[] | null>(null)
  const [faltan, setFaltan] = useState<Faltan[]>([])
  const [semilla, setSemilla] = useState<number | null>(null)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const nombre = useMemo(() => new Map(participantes.map((p) => [p.id, p.nombre])), [participantes])
  const pabellon = pabellones.find((p) => p.id === pabellonId)
  const entrada = {
    ligaPabellonId: pabellonId,
    equipoIds,
    fecha,
    horaInicio,
    duracionMin: Number(duracion),
    partidosPorEquipo: Number(porEquipo),
  }

  const validacionDatos = validarDatosJornada(entrada)
  const equiposElegidos = participantes.filter((p) => equipoIds.includes(p.id))
  const validacionPartidos =
    partidos && validacionDatos.ok
      ? validarPartidosJornada(partidos, { equipoIds, yaCruzados, datos: validacionDatos.datos })
      : null

  function alternarEquipo(id: string) {
    setEquipoIds((actuales) => (actuales.includes(id) ? actuales.filter((x) => x !== id) : [...actuales, id]))
  }

  async function proponer(nuevaSemilla?: number) {
    if (cargando) return
    setError(null)
    if (!validacionDatos.ok) {
      setError(validacionDatos.error)
      return
    }
    if (!pabellon) {
      setError('Elige un pabellón de la liga.')
      return
    }
    if (equipoIds.length < 2) {
      setError('Elige al menos dos equipos para la jornada.')
      return
    }
    setCargando(true)
    try {
      const respuesta = await proponerJornadaLiga(edicionId, entrada, nuevaSemilla)
      if (!respuesta.ok) {
        setError(respuesta.error)
        return
      }
      setPartidos(respuesta.partidos)
      setFaltan(respuesta.faltan)
      setSemilla(respuesta.semilla)
    } catch {
      setError('No se ha podido generar la propuesta. Comprueba la conexión e inténtalo de nuevo.')
    } finally {
      setCargando(false)
    }
  }

  async function confirmar() {
    if (cargando || !partidos) return
    setError(null)
    setCargando(true)
    try {
      const respuesta = await confirmarJornadaLiga(edicionId, entrada, partidos)
      if (respuesta.ok) {
        onConfirmada(respuesta.avisos)
        return
      }
      setError(respuesta.error)
    } catch {
      setError('No se ha podido guardar la jornada. Comprueba la conexión e inténtalo de nuevo.')
    } finally {
      setCargando(false)
    }
  }

  function cambiar(indice: number, cambios: Partial<PartidoPropuesto>) {
    setPartidos((actuales) => (actuales ?? []).map((p, i) => (i === indice ? { ...p, ...cambios } : p)))
  }

  function anadirPartido() {
    setPartidos((actuales) => {
      const lista = actuales ?? []
      const franja = lista.length === 0 ? 0 : Math.max(...lista.map((p) => p.franja)) + 1
      return [...lista, { localId: equipoIds[0], visitanteId: equipoIds[1], franja, cancha: 1 }]
    })
  }

  const franjaMax = partidos && partidos.length > 0 ? Math.max(...partidos.map((p) => p.franja)) + 3 : 3
  const franjas = Array.from({ length: franjaMax }, (_, i) => i).filter(
    (i) => validacionDatos.ok && horaDeFranja(validacionDatos.datos.horaInicio, validacionDatos.datos.duracionMin, i) !== null
  )
  const nCanchas = pabellon?.canchas.length ?? 2

  return (
    <Modal titulo="Añadir jornada" onCerrar={() => !cargando && onCerrar()} ancho="xl" conCerrar>
      {partidos === null ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void proponer()
          }}
          noValidate
          className="flex flex-col gap-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Fecha *" htmlFor="jornada-fecha">
              <input id="jornada-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={CLASE_CAMPO} />
            </FormField>
            <FormField label="Pabellón *" htmlFor="jornada-pabellon">
              <select id="jornada-pabellon" value={pabellonId} onChange={(e) => setPabellonId(e.target.value)} className={CLASE_CAMPO}>
                {pabellones.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Hora del primer partido *" htmlFor="jornada-hora">
              <input id="jornada-hora" type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} className={CLASE_CAMPO} />
            </FormField>
            <FormField label="Duración de cada partido (min) *" htmlFor="jornada-duracion">
              <input id="jornada-duracion" type="number" min={10} max={300} value={duracion} onChange={(e) => setDuracion(e.target.value)} className={CLASE_CAMPO} />
            </FormField>
            <FormField label="Partidos por equipo *" htmlFor="jornada-por-equipo" helper="Normalmente 2.">
              <input id="jornada-por-equipo" type="number" min={1} max={6} value={porEquipo} onChange={(e) => setPorEquipo(e.target.value)} className={CLASE_CAMPO} />
            </FormField>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 font-body text-sm font-medium text-ink">Equipos que juegan *</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {participantes.map((p) => (
                <label key={p.id} className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 font-body text-sm text-ink">
                  <input type="checkbox" checked={equipoIds.includes(p.id)} onChange={() => alternarEquipo(p.id)} />
                  <span>{p.nombre}</span>
                  <span className="text-text-secondary">· {p.clubNombre}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {error && (
            <p role="alert" className="font-body text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={onCerrar} disabled={cargando}>
              Cancelar
            </SecondaryButton>
            <PrimaryButton type="submit" disabled={cargando}>
              {cargando ? 'Generando…' : 'Proponer enfrentamientos'}
            </PrimaryButton>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="font-body text-sm text-text-secondary">
            {pabellon?.nombre} · {fecha} · {horaInicio} · {duracion} min. Revisa los enfrentamientos: puedes cambiarlos, quitarlos o añadir otros.
          </p>

          {faltan.length > 0 && (
            <p role="status" className="font-body text-sm text-ink">
              No se ha podido dar a todos el número de partidos pedido. Les falta:{' '}
              {faltan.map((f) => `${nombre.get(f.equipoId) ?? 'Equipo'} (${f.faltan})`).join(', ')}.
            </p>
          )}

          <ul className="flex flex-col gap-2">
            {partidos.map((p, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-2">
                <select aria-label={`Hora del partido ${i + 1}`} value={p.franja} onChange={(e) => cambiar(i, { franja: Number(e.target.value) })} className={`${CLASE_CAMPO} w-24`}>
                  {(franjas.includes(p.franja) ? franjas : [...franjas, p.franja]).map((f) => (
                    <option key={f} value={f}>
                      {validacionDatos.ok ? (horaDeFranja(validacionDatos.datos.horaInicio, validacionDatos.datos.duracionMin, f) ?? '—') : f}
                    </option>
                  ))}
                </select>
                <select aria-label={`Cancha del partido ${i + 1}`} value={p.cancha} onChange={(e) => cambiar(i, { cancha: Number(e.target.value) === 2 ? 2 : 1 })} className={`${CLASE_CAMPO} w-32`}>
                  {Array.from({ length: nCanchas }, (_, c) => (
                    <option key={c} value={c + 1}>
                      {pabellon?.canchas[c] ?? `Cancha ${c + 1}`}
                    </option>
                  ))}
                </select>
                <select aria-label={`Local del partido ${i + 1}`} value={p.localId} onChange={(e) => cambiar(i, { localId: e.target.value })} className={`${CLASE_CAMPO} min-w-0 flex-1`}>
                  {equiposElegidos.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nombre}
                    </option>
                  ))}
                </select>
                <span className="font-body text-sm text-text-secondary">vs</span>
                <select aria-label={`Visitante del partido ${i + 1}`} value={p.visitanteId} onChange={(e) => cambiar(i, { visitanteId: e.target.value })} className={`${CLASE_CAMPO} min-w-0 flex-1`}>
                  {equiposElegidos.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nombre}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setPartidos((actuales) => (actuales ?? []).filter((_, j) => j !== i))}
                  className="rounded-lg p-1.5 text-danger hover:bg-marfil"
                  aria-label={`Quitar el partido ${i + 1}`}
                  title="Quitar partido"
                >
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>

          {partidos.length === 0 && <p className="font-body text-sm text-text-secondary">No hay enfrentamientos. Pide otra propuesta o añade uno a mano.</p>}

          {validacionPartidos && !validacionPartidos.ok && (
            <ul role="alert" className="flex list-disc flex-col gap-1 pl-5 font-body text-sm text-danger">
              {validacionPartidos.errores.map((texto) => (
                <li key={texto}>{texto}</li>
              ))}
            </ul>
          )}
          {error && (
            <p role="alert" className="font-body text-sm text-danger">
              {error}
            </p>
          )}

          <div className="flex flex-wrap justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <SecondaryButton type="button" onClick={() => setPartidos(null)} disabled={cargando}>
                Volver
              </SecondaryButton>
              <SecondaryButton type="button" onClick={() => void proponer((semilla ?? 0) + 1)} disabled={cargando}>
                Otra propuesta
              </SecondaryButton>
              <SecondaryButton type="button" onClick={anadirPartido} disabled={cargando || equipoIds.length < 2}>
                Añadir partido
              </SecondaryButton>
            </div>
            <PrimaryButton type="button" onClick={() => void confirmar()} disabled={cargando || partidos.length === 0 || (validacionPartidos !== null && !validacionPartidos.ok)}>
              {cargando ? 'Guardando…' : 'Confirmar jornada'}
            </PrimaryButton>
          </div>
        </div>
      )}
    </Modal>
  )
}

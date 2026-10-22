'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import SelectorOcupacionPartido from './SelectorOcupacionPartido'
import BloqueResultadoManual from './BloqueResultadoManual'
import { useOcupacionPartido } from '@/lib/partidos/useOcupacionPartido'
import { entrenadorTrasCambiarEquipo } from '@/lib/partidos/entrenadorPorDefecto'
import { construirFechaHora, fechaHoyEnZonaClub, horaAhoraEnZonaClub } from '@/lib/zonaHoraria'
import { DURACION_PARTIDO_MINUTOS_POR_DEFECTO } from '@/lib/duracionPartido'
import type { DatosPartido } from '@/app/admin/temporadas/partidosActions'
import { ESTADOS_PARTIDO, ETIQUETA_ESTADO_PARTIDO, TONO_ESTADO_PARTIDO } from '@/lib/estadosPartido'
import {
  textoFechaPartido,
  type AccionesGestionPartidos,
  type PartidoEditable,
  type EquipoOpcion,
  type EntrenadorOpcion,
  type PabellonOpcion,
} from '@/lib/partidos/gestionPartidos'
import { useZonaClub } from '@/components/ProveedorZonaClub'

const SIN_ENTRENADOR = ''

// `partido.fechaHora` llega como texto plano de `pg` (techdebt #173, p. ej.
// "2030-11-15 17:30:00+00", en UTC) — no se puede recortar el texto
// directamente para obtener la fecha/hora local del club: cerca de
// medianoche el día en la zona del club puede no coincidir con el de UTC.
function fechaHoraLocal(iso: string, zona: string) {
  const fecha = new Date(iso)
  return { fecha: fechaHoyEnZonaClub(zona, fecha).fechaISO, hora: horaAhoraEnZonaClub(zona, fecha) }
}

type ModalPartidoProps = {
  partido: PartidoEditable
  /** Feature #755: por props, ver `AccionesGestionPartidos`. */
  acciones: Pick<AccionesGestionPartidos, 'actualizar' | 'cambiarEstado' | 'comprobarConflicto' | 'guardarResultado' | 'quitarResultado'>
  equipos: EquipoOpcion[]
  entrenadores: EntrenadorOpcion[]
  pabellones: PabellonOpcion[]
  onCerrar: () => void
  onGuardado: () => void
}

/**
 * Detalle, edición y cambio de estado de un partido existente (issue #346)
 * — mismo criterio que `ModalOperacion`: un único sitio, con el cambio de
 * estado (incluida la gestión de aplazamiento) como acción separada de la
 * edición de campos, cada una con su propio guardado. Feature #755: se abre
 * desde «Gestionar partido» del detalle de un partido en el módulo Partidos
 * de Administración (antes, desde la ficha de la temporada). Feature #799:
 * con el bloque «Resultado» (`BloqueResultadoManual`) en partidos ya
 * empezados.
 */
export default function ModalPartido({ partido, acciones, equipos, entrenadores, pabellones, onCerrar, onGuardado }: ModalPartidoProps) {
  const zona = useZonaClub()
  const inicial = fechaHoraLocal(partido.fechaHora, zona)

  const [equipoId, setEquipoId] = useState(partido.equipoId)
  const [rival, setRival] = useState(partido.rival)
  const [fecha, setFecha] = useState(inicial.fecha)
  const [hora, setHora] = useState(inicial.hora)
  const [esLocal, setEsLocal] = useState(partido.esLocal)
  const seleccionOcupacion = useOcupacionPartido(pabellones, partido.ocupacion)
  const [lugar, setLugar] = useState(partido.lugar ?? '')
  const [direccion, setDireccion] = useState(partido.direccion ?? '')
  const [jornada, setJornada] = useState(partido.jornada ?? '')
  const [competicion, setCompeticion] = useState(partido.competicion ?? '')
  const [entrenadorId, setEntrenadorId] = useState(partido.entrenadorId ?? SIN_ENTRENADOR)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  // Feature #799: el bloque «Resultado», solo si el partido ya ha empezado.
  const [empezado] = useState(() => new Date(partido.fechaHora).getTime() <= Date.now())

  const [nuevoEstado, setNuevoEstado] = useState(partido.estado)
  const [errorEstado, setErrorEstado] = useState<string | null>(null)
  const [cambiandoEstado, setCambiandoEstado] = useState(false)

  function cambiarEquipo(nuevoEquipoId: string) {
    setEntrenadorId(entrenadorTrasCambiarEquipo(equipos, equipoId, nuevoEquipoId, entrenadorId))
    setEquipoId(nuevoEquipoId)
  }

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault()

    if (!equipoId || !rival.trim() || !fecha || !hora) {
      setError('Completa equipo, rival, fecha y hora.')
      return
    }
    const ocupacion = esLocal ? seleccionOcupacion.ocupacion() : null
    if (esLocal && !ocupacion) {
      setError(seleccionOcupacion.pabellonId ? 'Selecciona al menos una cancha.' : 'Selecciona el pabellón donde se juega.')
      return
    }
    if (!esLocal && !lugar.trim()) {
      setError('Indica el lugar donde se juega.')
      return
    }

    setError(null)
    setGuardando(true)

    // Aviso no bloqueante (issue #348, mismo patrón que FormularioPartido) —
    // se descarta el propio partido de los conflictos (comprobar_conflicto_
    // horario no sabe que esta fila es la que se está editando).
    if (esLocal) {
      const resultadoConflicto = await acciones.comprobarConflicto(
        seleccionOcupacion.canchasAComprobar(),
        construirFechaHora(zona, fecha, hora),
        DURACION_PARTIDO_MINUTOS_POR_DEFECTO,
        equipoId
      )
      if (!resultadoConflicto.ok) {
        setGuardando(false)
        setError(resultadoConflicto.error)
        return
      }
      const conflictosAjenos = resultadoConflicto.conflictos.filter((c) => c.sesion_id !== partido.id)
      if (conflictosAjenos.length > 0) {
        const deCancha = conflictosAjenos.filter((c) => c.motivo === 'cancha')
        const deEquipo = conflictosAjenos.filter((c) => c.motivo === 'equipo')
        const avisos: string[] = []
        if (deCancha.length > 0) {
          avisos.push(
            `Ya hay algo programado en esa cancha que se solapa: ${deCancha.map((c) => `${c.equipo_nombre} a las ${c.hora_texto}`).join(', ')}.`
          )
        }
        if (deEquipo.length > 0) {
          avisos.push(`Este equipo ya tiene otro compromiso a las ${deEquipo.map((c) => c.hora_texto).join(', ')} en otro sitio.`)
        }
        const seguro = confirm(`${avisos.join('\n')}\n\n¿Seguro que quieres guardar igualmente?`)
        if (!seguro) {
          setGuardando(false)
          return
        }
      }
    }

    const datos: DatosPartido = {
      equipoId,
      rival: rival.trim(),
      fechaHoraISO: construirFechaHora(zona, fecha, hora),
      esLocal,
      ocupacion,
      lugar: esLocal ? null : lugar.trim(),
      direccion: esLocal ? null : direccion.trim() || null,
      jornada: jornada.trim() || null,
      competicion: competicion.trim() || null,
      entrenadorId: entrenadorId || null,
    }

    const resultado = await acciones.actualizar(partido.id, datos)
    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onGuardado()
  }

  async function guardarEstado() {
    setCambiandoEstado(true)
    setErrorEstado(null)
    const resultado = await acciones.cambiarEstado(partido.id, nuevoEstado)
    setCambiandoEstado(false)

    if (!resultado.ok) {
      setErrorEstado(resultado.error)
      return
    }
    onGuardado()
  }

  return (
    <Modal titulo="Gestionar partido" onCerrar={onCerrar} conCerrar>
      <div className="flex max-h-[75vh] flex-col gap-4 overflow-y-auto pr-1">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge label={ETIQUETA_ESTADO_PARTIDO[partido.estado] ?? partido.estado} tono={TONO_ESTADO_PARTIDO[partido.estado] ?? 'neutral'} />
          <span className="font-body text-sm text-text-secondary">{textoFechaPartido(partido, zona)}</span>
        </div>

        <div className="flex flex-col gap-3 border-b border-line pb-4">
          <FormField label="Estado" htmlFor="partido-estado">
            <select
              id="partido-estado"
              value={nuevoEstado}
              onChange={(e) => setNuevoEstado(e.target.value)}
              className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none"
            >
              {ESTADOS_PARTIDO.map((estado) => (
                <option key={estado} value={estado}>
                  {ETIQUETA_ESTADO_PARTIDO[estado]}
                </option>
              ))}
            </select>
          </FormField>
          {errorEstado && <p className="text-sm font-body text-danger">{errorEstado}</p>}
          <SecondaryButton type="button" onClick={guardarEstado} disabled={cambiandoEstado || nuevoEstado === partido.estado} className="self-end">
            {cambiandoEstado ? 'Cambiando…' : 'Cambiar estado'}
          </SecondaryButton>
        </div>

        {empezado && (
          <BloqueResultadoManual
            partido={partido}
            equipoNombre={equipos.find((e) => e.id === partido.equipoId)?.nombre ?? 'Mi equipo'}
            acciones={acciones}
            onGuardado={onGuardado}
          />
        )}

        <form onSubmit={guardar} className="flex flex-col gap-3">
          <FormField label="Equipo" htmlFor="editar-partido-equipo">
            <select
              id="editar-partido-equipo"
              value={equipoId}
              onChange={(e) => cambiarEquipo(e.target.value)}
              className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none"
            >
              {equipos.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.nombre}
                </option>
              ))}
            </select>
          </FormField>

          <FormField label="Rival" htmlFor="editar-partido-rival">
            <input
              id="editar-partido-rival"
              type="text"
              value={rival}
              onChange={(e) => setRival(e.target.value)}
              className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
            />
          </FormField>

          <div className="flex gap-3">
            <div className="min-w-0 flex-1">
              <FormField label="Fecha" htmlFor="editar-partido-fecha">
                <input
                  id="editar-partido-fecha"
                  type="date"
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
                />
              </FormField>
            </div>
            <div className="min-w-0 flex-1">
              <FormField label="Hora" htmlFor="editar-partido-hora">
                <input
                  id="editar-partido-hora"
                  type="time"
                  step={60}
                  value={hora}
                  onChange={(e) => setHora(e.target.value)}
                  className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
                />
              </FormField>
            </div>
          </div>

          <FormField label="Sede" htmlFor="editar-partido-sede">
            <select
              id="editar-partido-sede"
              value={esLocal ? 'local' : 'visitante'}
              onChange={(e) => setEsLocal(e.target.value === 'local')}
              className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none"
            >
              <option value="local">Local</option>
              <option value="visitante">Visitante</option>
            </select>
          </FormField>

          {esLocal ? (
            <SelectorOcupacionPartido
              pabellones={pabellones}
              pabellonId={seleccionOcupacion.pabellonId}
              modo={seleccionOcupacion.modo}
              canchaIds={seleccionOcupacion.canchaIds}
              onChangePabellon={seleccionOcupacion.cambiarPabellon}
              onChangeModo={seleccionOcupacion.setModo}
              onAlternarCancha={seleccionOcupacion.alternarCancha}
              idPrefix="editar-partido-"
            />
          ) : (
            <>
              <FormField label="Lugar" htmlFor="editar-partido-lugar">
                <input
                  id="editar-partido-lugar"
                  type="text"
                  value={lugar}
                  onChange={(e) => setLugar(e.target.value)}
                  className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
                />
              </FormField>
              <FormField label="Dirección (opcional)" htmlFor="editar-partido-direccion">
                <input
                  id="editar-partido-direccion"
                  type="text"
                  value={direccion}
                  onChange={(e) => setDireccion(e.target.value)}
                  placeholder="Para el enlace 'Cómo llegar' del deportista"
                  className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
                />
              </FormField>
            </>
          )}

          <div className="flex gap-3">
            <div className="min-w-0 flex-1">
              <FormField label="Jornada" htmlFor="editar-partido-jornada">
                <input
                  id="editar-partido-jornada"
                  type="text"
                  value={jornada}
                  onChange={(e) => setJornada(e.target.value)}
                  className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
                />
              </FormField>
            </div>
            <div className="min-w-0 flex-1">
              <FormField label="Competición" htmlFor="editar-partido-competicion">
                <input
                  id="editar-partido-competicion"
                  type="text"
                  value={competicion}
                  onChange={(e) => setCompeticion(e.target.value)}
                  className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
                />
              </FormField>
            </div>
          </div>

          <FormField label="Entrenador" htmlFor="editar-partido-entrenador">
            <select
              id="editar-partido-entrenador"
              value={entrenadorId}
              onChange={(e) => setEntrenadorId(e.target.value)}
              className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none"
            >
              <option value={SIN_ENTRENADOR}>Sin asignar</option>
              {entrenadores.map((en) => (
                <option key={en.id} value={en.id}>
                  {en.nombre}
                </option>
              ))}
            </select>
          </FormField>

          {error && <p className="text-sm font-body text-danger">{error}</p>}

          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={onCerrar} disabled={guardando}>
              Cerrar
            </SecondaryButton>
            <PrimaryButton type="submit" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </PrimaryButton>
          </div>
        </form>
      </div>
    </Modal>
  )
}

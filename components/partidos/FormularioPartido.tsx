'use client'

import { useState } from 'react'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SelectorOcupacionPartido from './SelectorOcupacionPartido'
import { useOcupacionPartido } from '@/lib/partidos/useOcupacionPartido'
import { entrenadorTrasCambiarEquipo, principalDelEquipo } from '@/lib/partidos/entrenadorPorDefecto'
import { construirFechaHora } from '@/lib/zonaHoraria'
import { DURACION_PARTIDO_MINUTOS_POR_DEFECTO } from '@/lib/duracionPartido'
import type { DatosPartido } from '@/app/admin/temporadas/partidosActions'
import type { AccionesGestionPartidos, EquipoOpcion, EntrenadorOpcion, PabellonOpcion } from '@/lib/partidos/gestionPartidos'
import { useZonaClub } from '@/components/ProveedorZonaClub'

const SIN_ENTRENADOR = ''

type FormularioPartidoProps = {
  /** Feature #755: por props, ver `AccionesGestionPartidos`. */
  acciones: Pick<AccionesGestionPartidos, 'crear' | 'comprobarConflicto'>
  equipos: EquipoOpcion[]
  entrenadores: EntrenadorOpcion[]
  pabellones: PabellonOpcion[]
  onCreado: () => void
}

/**
 * Alta de partido (issue #346) — campos fijados por la issue: equipo, rival,
 * fecha/hora, local/visitante (pabellón+cancha o lugar libre), jornada,
 * competición, entrenador. Sin campos de balones: esos son operativos del
 * día del partido (#347, entrenador), no de esta alta administrativa.
 * Feature #755: se abre desde «Nuevo partido» del módulo Partidos de
 * Administración (antes, desde la ficha de la temporada).
 */
export default function FormularioPartido({ acciones, equipos, entrenadores, pabellones, onCreado }: FormularioPartidoProps) {
  const zona = useZonaClub()
  const [equipoId, setEquipoId] = useState(equipos[0]?.id ?? '')
  const [rival, setRival] = useState('')
  const [fecha, setFecha] = useState('')
  const [hora, setHora] = useState('')
  const [esLocal, setEsLocal] = useState(true)
  const seleccionOcupacion = useOcupacionPartido(pabellones)
  const [lugar, setLugar] = useState('')
  const [direccion, setDireccion] = useState('')
  const [jornada, setJornada] = useState('')
  const [competicion, setCompeticion] = useState('')
  // Feature #587: por defecto, el entrenador principal del equipo elegido.
  const [entrenadorId, setEntrenadorId] = useState(() => principalDelEquipo(equipos, equipos[0]?.id ?? ''))
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  function cambiarEquipo(nuevoEquipoId: string) {
    setEntrenadorId(entrenadorTrasCambiarEquipo(equipos, equipoId, nuevoEquipoId, entrenadorId))
    setEquipoId(nuevoEquipoId)
  }

  async function crear(evento: React.FormEvent) {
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

    // Aviso no bloqueante (issue #348, mismo patrón que
    // app/entrenador/puntual/page.tsx): un partido de visitante no tiene
    // cancha propia del club, así que no hay nada que comprobar.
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
      if (resultadoConflicto.conflictos.length > 0) {
        const deCancha = resultadoConflicto.conflictos.filter((c) => c.motivo === 'cancha')
        const deEquipo = resultadoConflicto.conflictos.filter((c) => c.motivo === 'equipo')
        const avisos: string[] = []
        if (deCancha.length > 0) {
          avisos.push(
            `Ya hay algo programado en esa cancha que se solapa: ${deCancha.map((c) => `${c.equipo_nombre} a las ${c.hora_texto}`).join(', ')}.`
          )
        }
        if (deEquipo.length > 0) {
          avisos.push(`Este equipo ya tiene otro compromiso a las ${deEquipo.map((c) => c.hora_texto).join(', ')} en otro sitio.`)
        }
        const seguro = confirm(`${avisos.join('\n')}\n\n¿Seguro que quieres crear igualmente el partido?`)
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

    const resultado = await acciones.crear(datos)
    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onCreado()
  }

  return (
    <form onSubmit={crear} className="flex max-h-[75vh] flex-col gap-3 overflow-y-auto pr-1">
      <FormField label="Equipo" htmlFor="partido-equipo">
        <select
          id="partido-equipo"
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

      <FormField label="Rival" htmlFor="partido-rival">
        <input
          id="partido-rival"
          type="text"
          value={rival}
          onChange={(e) => setRival(e.target.value)}
          placeholder="Nombre del equipo rival"
          className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
        />
      </FormField>

      <div className="flex gap-3">
        <div className="min-w-0 flex-1">
          <FormField label="Fecha" htmlFor="partido-fecha">
            <input
              id="partido-fecha"
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
            />
          </FormField>
        </div>
        <div className="min-w-0 flex-1">
          <FormField label="Hora" htmlFor="partido-hora">
            <input
              id="partido-hora"
              type="time"
              step={60}
              value={hora}
              onChange={(e) => setHora(e.target.value)}
              className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
            />
          </FormField>
        </div>
      </div>

      <FormField label="Sede" htmlFor="partido-sede">
        <select
          id="partido-sede"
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
          idPrefix="partido-"
        />
      ) : (
        <>
          <FormField label="Lugar" htmlFor="partido-lugar">
            <input
              id="partido-lugar"
              type="text"
              value={lugar}
              onChange={(e) => setLugar(e.target.value)}
              placeholder="Pabellón del rival, ciudad…"
              className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
            />
          </FormField>
          <FormField label="Dirección (opcional)" htmlFor="partido-direccion">
            <input
              id="partido-direccion"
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
          <FormField label="Jornada" htmlFor="partido-jornada">
            <input
              id="partido-jornada"
              type="text"
              value={jornada}
              onChange={(e) => setJornada(e.target.value)}
              placeholder="Opcional"
              className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
            />
          </FormField>
        </div>
        <div className="min-w-0 flex-1">
          <FormField label="Competición" htmlFor="partido-competicion">
            <input
              id="partido-competicion"
              type="text"
              value={competicion}
              onChange={(e) => setCompeticion(e.target.value)}
              placeholder="Opcional"
              className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
            />
          </FormField>
        </div>
      </div>

      <FormField label="Entrenador" htmlFor="partido-entrenador">
        <select
          id="partido-entrenador"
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

      <PrimaryButton type="submit" tono="accion" disabled={guardando} className="self-end">
        {guardando ? 'Creando…' : 'Crear partido'}
      </PrimaryButton>
    </form>
  )
}

'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { construirFechaHora } from '@/lib/zonaHoraria'
import { tipoBalonDeEquipo } from '@/lib/clasificacionEquipos'
import {
  cargarDatosEntrenamientoPuntual,
  comprobarConflictoHorarioPuntual,
  crearEntrenamientoPuntual,
} from './actions'

type Cancha = { id: string; nombre: string }
type Pabellon = { id: string; nombre: string; canchas: Cancha[] }
type Equipo = { id: string; nombre: string; tipo_liga: string | null }

const OTRO_EQUIPO = '__otro__'

function aMinutos(horaHHMM: string): number {
  const [h, m] = horaHHMM.split(':').map(Number)
  return h * 60 + m
}

function minutosAHora(totalMinutos: number): string {
  const minutosEnDia = ((totalMinutos % 1440) + 1440) % 1440
  const horas = Math.floor(minutosEnDia / 60)
  const minutos = minutosEnDia % 60
  return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`
}

// Límite de duración para un entrenamiento (los partidos, sin implementar
// todavía, no tienen por qué compartir este tope).
const DURACION_MAXIMA_MINUTOS = 180

// Duración real entre dos horas del día, contemplando que el entrenamiento
// cruce la medianoche (p. ej. 23:30 a 00:30 son 60 minutos, no un valor
// negativo). Aritmética pura sobre las horas introducidas por el usuario —
// no depende de la hora ni la zona horaria del servidor.
function duracionEnMinutos(horaInicio: string, horaFin: string): number {
  if (horaInicio === horaFin) return 0
  const diferencia = aMinutos(horaFin) - aMinutos(horaInicio)
  return diferencia > 0 ? diferencia : diferencia + 1440
}

export default function PaginaEntrenamientoPuntual() {
  const router = useRouter()

  const [cargando, setCargando] = useState(true)
  const [misEquipos, setMisEquipos] = useState<Equipo[]>([])
  const [todosLosEquipos, setTodosLosEquipos] = useState<Equipo[]>([])
  const [pabellones, setPabellones] = useState<Pabellon[]>([])

  const [equipoId, setEquipoId] = useState('')
  const [otroEquipoId, setOtroEquipoId] = useState('')
  const [pabellonId, setPabellonId] = useState('')
  const [canchaId, setCanchaId] = useState('')
  const [fecha, setFecha] = useState('')
  const [hora, setHora] = useState('')
  const [horaFin, setHoraFin] = useState('')

  const [error, setError] = useState<string | null>(null)
  const [creando, setCreando] = useState(false)

  useEffect(() => {
    async function cargar() {
      const { misEquipos, todosLosEquipos, pabellones } = await cargarDatosEntrenamientoPuntual()
      setMisEquipos(misEquipos)
      setTodosLosEquipos(todosLosEquipos)
      setPabellones(pabellones)
      setCargando(false)
    }
    cargar()
  }, [])

  const canchasDelPabellon = pabellones.find((p) => p.id === pabellonId)?.canchas ?? []

  useEffect(() => {
    if (canchasDelPabellon.length === 1 && canchaId !== canchasDelPabellon[0].id) {
      setCanchaId(canchasDelPabellon[0].id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pabellonId])

  function cambiarHoraInicio(nuevaHora: string) {
    const horaAnterior = hora
    setHora(nuevaHora)

    if (!horaFin) {
      setHoraFin(minutosAHora(aMinutos(nuevaHora) + 90))
    } else if (horaAnterior) {
      const duracionActual = aMinutos(horaFin) - aMinutos(horaAnterior)
      setHoraFin(minutosAHora(aMinutos(nuevaHora) + duracionActual))
    }
  }

  const equipoIdFinal = equipoId === OTRO_EQUIPO ? otroEquipoId : equipoId

  async function crear(evento: React.FormEvent) {
    evento.preventDefault()

    if (!equipoIdFinal || !canchaId || !fecha || !hora || !horaFin) {
      setError('Completa equipo, pabellón/cancha, fecha, hora de inicio y hora de fin.')
      return
    }

    const duracionMinutos = duracionEnMinutos(hora, horaFin)

    if (duracionMinutos <= 0) {
      setError('La hora de fin debe ser distinta de la hora de inicio.')
      return
    }

    if (duracionMinutos > DURACION_MAXIMA_MINUTOS) {
      setError('Un entrenamiento no puede durar más de 3 horas.')
      return
    }

    setError(null)

    const fechaHora = construirFechaHora(fecha, hora)

    if (new Date(fechaHora) < new Date()) {
      setError('No puedes crear un entrenamiento en una fecha u hora que ya ha pasado.')
      return
    }

    setCreando(true)

    const equipoElegido = [...misEquipos, ...todosLosEquipos].find((eq) => eq.id === equipoIdFinal)
    const tipoBalon = tipoBalonDeEquipo(equipoElegido?.tipo_liga ?? null)

    const resultadoConflicto = await comprobarConflictoHorarioPuntual(canchaId, fechaHora, duracionMinutos, equipoIdFinal)

    if (!resultadoConflicto.ok) {
      setCreando(false)
      setError(resultadoConflicto.error)
      return
    }

    if (resultadoConflicto.conflictos.length > 0) {
      const deCancha = resultadoConflicto.conflictos.filter((c) => c.motivo === 'cancha')
      const deEquipo = resultadoConflicto.conflictos.filter((c) => c.motivo === 'equipo')
      const avisos: string[] = []
      if (deCancha.length > 0) {
        avisos.push(
          `Ya hay un entrenamiento planificado en esa cancha que se solapa: ${deCancha.map((c) => `${c.equipo_nombre} a las ${c.hora_texto}`).join(', ')}.`
        )
      }
      if (deEquipo.length > 0) {
        // Issue #164: el propio equipo ya entrena a esa hora en otra cancha
        // (dos ramas distintas de comprobar_conflicto_horario() según motivo,
        // no bloquea — un equipo puede desdoblarse en dos pistas a propósito).
        avisos.push(`Este equipo ya tiene otro entrenamiento a las ${deEquipo.map((c) => c.hora_texto).join(', ')} en otra cancha.`)
      }
      const seguro = confirm(
        `${avisos.join('\n')}\n\n¿Seguro que quieres crear igualmente el tuyo? Se avisará al gestor de material del posible conflicto.`
      )
      if (!seguro) {
        setCreando(false)
        return
      }
    }

    const resultadoCrear = await crearEntrenamientoPuntual({
      equipoId: equipoIdFinal,
      canchaId,
      fechaHora,
      duracionMinutos,
      tipoBalon,
    })

    setCreando(false)

    if (!resultadoCrear.ok) {
      setError(resultadoCrear.error)
      return
    }

    // No se navega a la pantalla de la sesión: hacerlo la marcaría "en_curso"
    // de inmediato (ver app/entrenador/sesion/[id]/page.tsx), como si el
    // entrenamiento arrancara solo al crearse. El entrenador debe entrar de
    // forma explícita desde la lista para que pase a estar "En curso".
    router.push('/entrenador')
  }

  if (cargando) {
    return <div className="flex items-center justify-center py-16 text-sm text-gray-400">Cargando…</div>
  }

  return (
    <div className="flex items-center justify-center px-4 py-8 md:py-14">
      <form onSubmit={crear} className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-[#DCEAD1] p-6">
        <h1 className="font-display uppercase text-xl font-semibold tracking-wide text-[var(--tinta)] mb-1">
          Entrenamiento puntual
        </h1>
        <p className="text-xs text-gray-500 mb-5">
          Para un entrenamiento suelto, fuera del calendario habitual del equipo.
        </p>

        <label className="block text-xs text-gray-600 mb-1">Equipo</label>
        <select
          value={equipoId}
          onChange={(e) => { setEquipoId(e.target.value); setOtroEquipoId('') }}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-2"
        >
          <option value="">Selecciona…</option>
          {misEquipos.map((eq) => <option key={eq.id} value={eq.id}>{eq.nombre}</option>)}
          <option value={OTRO_EQUIPO}>Otro equipo del club…</option>
        </select>

        {equipoId === OTRO_EQUIPO && (
          <select
            value={otroEquipoId}
            onChange={(e) => setOtroEquipoId(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-2"
          >
            <option value="">Selecciona el equipo…</option>
            {todosLosEquipos.map((eq) => <option key={eq.id} value={eq.id}>{eq.nombre}</option>)}
          </select>
        )}

        <div className="mb-4" />

        <label className="block text-xs text-gray-600 mb-1">Pabellón</label>
        <select
          value={pabellonId}
          onChange={(e) => { setPabellonId(e.target.value); setCanchaId('') }}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-4"
        >
          <option value="">Selecciona…</option>
          {pabellones.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>

        {canchasDelPabellon.length > 1 && (
          <>
            <label className="block text-xs text-gray-600 mb-1">Cancha</label>
            <select
              value={canchaId}
              onChange={(e) => setCanchaId(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-4"
            >
              <option value="">Selecciona…</option>
              {canchasDelPabellon.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </>
        )}

        <label className="block text-xs text-gray-600 mb-1">Fecha</label>
        <input
          type="date"
          value={fecha}
          onChange={(e) => setFecha(e.target.value)}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm mb-4"
        />

        <div className="flex gap-3 mb-4">
          <div className="flex-1">
            <label className="block text-xs text-gray-600 mb-1">Hora inicio</label>
            <input type="time" step={60} value={hora} onChange={(e) => cambiarHoraInicio(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
          </div>
          <div className="flex-1">
            <label className="block text-xs text-gray-600 mb-1">Hora fin</label>
            <input type="time" step={60} value={horaFin} onChange={(e) => setHoraFin(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
          </div>
        </div>

        {error && <p className="text-sm text-[var(--rojo)] mb-3">{error}</p>}

        <button
          type="submit"
          disabled={creando}
          className="w-full bg-[var(--verde-oscuro)] text-white rounded-lg py-2.5 text-sm font-medium hover:bg-[var(--verde)] transition-colors disabled:opacity-50"
        >
          {creando ? 'Creando…' : 'Crear entrenamiento'}
        </button>
      </form>
    </div>
  )
}

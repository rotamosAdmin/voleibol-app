'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, CalendarPlus, Zap } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import PageHeader from '@/components/ui/PageHeader'
import PrimaryButton from '@/components/ui/PrimaryButton'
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
    return <div className="flex items-center justify-center py-16 font-body text-sm text-text-secondary">Cargando…</div>
  }

  const clasesCampo = 'h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none'

  return (
    <div className="mx-auto max-w-xl px-4 py-8 md:py-12">
      <Link href="/entrenador" className="mb-4 inline-flex items-center gap-1.5 font-body text-sm font-medium text-club hover:underline">
        <ArrowLeft size={16} aria-hidden="true" />
        Volver al menú
      </Link>

      <form onSubmit={crear} className="rounded-lg border border-line bg-surface p-6">
        <PageHeader
          titulo="Crear entrenamiento puntual"
          subtitulo="Indica los datos del entrenamiento puntual. No estará asociado al calendario habitual del equipo."
          icono={<Zap size={36} className="fill-current text-club" aria-hidden="true" />}
        />

        <div className="mt-5 flex flex-col gap-4">
          <FormField label="Equipo" htmlFor="equipo">
            <select
              id="equipo"
              value={equipoId}
              onChange={(e) => { setEquipoId(e.target.value); setOtroEquipoId('') }}
              className={clasesCampo}
            >
              <option value="">Selecciona…</option>
              {misEquipos.map((eq) => <option key={eq.id} value={eq.id}>{eq.nombre}</option>)}
              <option value={OTRO_EQUIPO}>Otro equipo del club…</option>
            </select>
          </FormField>

          {equipoId === OTRO_EQUIPO && (
            <FormField label="Selecciona el equipo" htmlFor="otro-equipo">
              <select
                id="otro-equipo"
                value={otroEquipoId}
                onChange={(e) => setOtroEquipoId(e.target.value)}
                className={clasesCampo}
              >
                <option value="">Selecciona el equipo…</option>
                {todosLosEquipos.map((eq) => <option key={eq.id} value={eq.id}>{eq.nombre}</option>)}
              </select>
            </FormField>
          )}

          <FormField label="Pabellón" htmlFor="pabellon">
            <select
              id="pabellon"
              value={pabellonId}
              onChange={(e) => { setPabellonId(e.target.value); setCanchaId('') }}
              className={clasesCampo}
            >
              <option value="">Selecciona…</option>
              {pabellones.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </FormField>

          {canchasDelPabellon.length > 1 && (
            <FormField label="Cancha" htmlFor="cancha">
              <select
                id="cancha"
                value={canchaId}
                onChange={(e) => setCanchaId(e.target.value)}
                className={clasesCampo}
              >
                <option value="">Selecciona…</option>
                {canchasDelPabellon.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </FormField>
          )}

          <FormField label="Fecha" htmlFor="fecha">
            <input
              id="fecha"
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className={clasesCampo}
            />
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Hora inicio" htmlFor="hora-inicio">
              <input
                id="hora-inicio"
                type="time"
                step={60}
                value={hora}
                onChange={(e) => cambiarHoraInicio(e.target.value)}
                className={clasesCampo}
              />
            </FormField>
            <FormField label="Hora fin" htmlFor="hora-fin">
              <input
                id="hora-fin"
                type="time"
                step={60}
                value={horaFin}
                onChange={(e) => setHoraFin(e.target.value)}
                className={clasesCampo}
              />
            </FormField>
          </div>

          {error && <p className="font-body text-sm text-danger">{error}</p>}

          <PrimaryButton type="submit" disabled={creando} className="w-full">
            <span className="inline-flex items-center justify-center gap-2">
              <CalendarPlus size={18} aria-hidden="true" />
              {creando ? 'Creando…' : 'Crear entrenamiento'}
            </span>
          </PrimaryButton>
        </div>
      </form>
    </div>
  )
}

'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'
import { construirFechaHora } from '@/lib/zonaHoraria'
import { tipoBalonDeEquipo } from '@/lib/clasificacionEquipos'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'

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
  const supabase = crearClienteSupabase()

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
      const { data: { user } } = await supabase.auth.getUser()

      const [{ data: eq }, { data: pab }, { data: misHorarios }] = await Promise.all([
        supabase.from('equipos').select('id, nombre, tipo_liga').order('nombre'),
        supabase.from('pabellones').select('id, nombre, canchas(id, nombre)').order('nombre'),
        user
          ? supabase.from('horarios_recurrentes').select('equipo_id, equipos(id, nombre, tipo_liga)').eq('entrenador_habitual_id', user.id)
          : Promise.resolve({ data: [] as any[] }),
      ])

      setTodosLosEquipos(eq ?? [])
      setPabellones(ordenarPabellonesConCanchas((pab as any) ?? []))

      const vistos = new Set<string>()
      const propios: Equipo[] = []
      for (const h of misHorarios ?? []) {
        const equipo = (h as any).equipos
        if (equipo && !vistos.has(equipo.id)) {
          vistos.add(equipo.id)
          propios.push(equipo)
        }
      }
      setMisEquipos(propios)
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

    const { data: conflictos, error: errorConflicto } = await supabase.rpc('comprobar_conflicto_horario', {
      p_cancha_id: canchaId,
      p_fecha_hora: fechaHora,
      p_duracion_minutos: duracionMinutos,
    })

    if (errorConflicto) {
      setCreando(false)
      setError('No se ha podido comprobar disponibilidad: ' + errorConflicto.message)
      return
    }

    if (conflictos && conflictos.length > 0) {
      const lista = conflictos.map((c: any) => `${c.equipo_nombre} a las ${c.hora_texto}`).join(', ')
      const seguro = confirm(
        `Ya hay un entrenamiento planificado en esa cancha que se solapa: ${lista}.\n\n¿Seguro que quieres crear igualmente el tuyo? Se avisará al gestor de material del posible conflicto.`
      )
      if (!seguro) {
        setCreando(false)
        return
      }
    }

    const { data: disponibles } = await supabase.rpc('balones_disponibles_cancha', {
      p_cancha_id: canchaId,
      p_tipo_balon: tipoBalon,
    })

    const { data: nuevaSesionId, error: errorCrear } = await supabase.rpc('crear_entrenamiento_puntual', {
      p_equipo_id: equipoIdFinal,
      p_cancha_id: canchaId,
      p_fecha_hora: fechaHora,
      p_balones_recibidos: disponibles ?? 0,
      p_duracion_minutos: duracionMinutos,
      p_tipo_balon: tipoBalon,
    })

    setCreando(false)

    if (errorCrear) {
      setError('No se ha podido crear el entrenamiento: ' + errorCrear.message)
      return
    }

    // Si al crear el entrenamiento se ha detectado un solapamiento, la RPC
    // ya ha dejado creada una incidencia de tipo conflicto_horario — hay
    // que avisar al gestor de material por email, igual que con cualquier
    // otra incidencia. No bloquea la navegación si falla.
    const { data: incidenciaConflicto } = await supabase
      .from('incidencias')
      .select('id')
      .eq('sesion_id', nuevaSesionId)
      .eq('tipo', 'conflicto_horario')
      .maybeSingle()

    if (incidenciaConflicto) {
      fetch('/api/notificar-incidencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ incidenciaId: incidenciaConflicto.id }),
      }).catch(() => {})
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

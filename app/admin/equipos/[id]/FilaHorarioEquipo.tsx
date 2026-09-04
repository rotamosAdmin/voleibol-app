'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'
import { DIAS_SEMANA, nombreDia } from '@/lib/diasSemana'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { useDecisionCambioEntrenador, sincronizarEntrenadorSesionDeHoy } from '@/lib/sincronizarEntrenadorHorario'
import ModalConflictoEntrenadorHabitual from '@/app/admin/horarios/ModalConflictoEntrenadorHabitual'

type Cancha = { id: string; nombre: string }
type Pabellon = { id: string; nombre: string; canchas: Cancha[] }
type Entrenador = { id: string; nombre: string }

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

// Dos horarios semanales se solapan aunque tengan días de la semana
// distintos, si uno de ellos cruza la medianoche: un horario del lunes que
// termina el martes de madrugada puede coincidir con uno del propio martes.
// inicio/fin son minutos "en bruto" (fin puede superar 1440 si cruza la
// medianoche, ver duracionEnMinutos). Solo hace falta comparar días
// iguales o consecutivos — con más de 24h de diferencia no pueden solaparse.
function seSolapanHorarios(
  diaA: number, inicioA: number, finA: number,
  diaB: number, inicioB: number, finB: number
): boolean {
  const diasPorDelante = ((diaB - diaA) % 7 + 7) % 7 // cuántos días después de A cae B
  if (diasPorDelante === 0) return inicioA < finB && inicioB < finA
  if (diasPorDelante === 1) return inicioA < finB + 1440 && inicioB + 1440 < finA
  if (diasPorDelante === 6) return inicioA < finB - 1440 && inicioB - 1440 < finA
  return false
}

type Horario = {
  id: string
  dia_semana: number
  hora_inicio: string
  duracion_minutos: number
  cancha_id: string
  entrenador_habitual_id: string | null
}

export default function FilaHorarioEquipo({
  horario, pabellones, entrenadores, nombreCancha, nombrePabellon, nombreEntrenador,
}: {
  horario: Horario
  pabellones: Pabellon[]
  entrenadores: Entrenador[]
  nombreCancha: string
  nombrePabellon: string
  nombreEntrenador: string
}) {
  const [editando, setEditando] = useState(false)
  const [diaSemana, setDiaSemana] = useState(String(horario.dia_semana))
  const [hora, setHora] = useState(horario.hora_inicio.slice(0, 5))
  const [horaFin, setHoraFin] = useState(
    minutosAHora(aMinutos(horario.hora_inicio.slice(0, 5)) + (horario.duracion_minutos ?? 90))
  )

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

  const [pabellonId, setPabellonId] = useState(
    pabellones.find((p) => p.canchas.some((c) => c.id === horario.cancha_id))?.id ?? ''
  )
  const [canchaId, setCanchaId] = useState(horario.cancha_id)
  const [entrenadorId, setEntrenadorId] = useState(horario.entrenador_habitual_id ?? '')
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  const router = useRouter()
  const supabase = crearClienteSupabase()
  const { conflicto, pedirDecision, decidir } = useDecisionCambioEntrenador()

  const canchasDelPabellon = pabellones.find((p) => p.id === pabellonId)?.canchas ?? []

  useEffect(() => {
    if (canchasDelPabellon.length === 1 && canchaId !== canchasDelPabellon[0].id) {
      setCanchaId(canchasDelPabellon[0].id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pabellonId])

  async function guardar() {
    if (diaSemana === '' || !hora || !horaFin || !canchaId || !entrenadorId) {
      setError('Completa todos los campos.')
      return
    }

    const duracionNum = duracionEnMinutos(hora, horaFin)

    if (duracionNum <= 0) {
      setError('La hora de fin debe ser distinta de la hora de inicio.')
      return
    }

    if (duracionNum > DURACION_MAXIMA_MINUTOS) {
      setError('Un entrenamiento no puede durar más de 3 horas.')
      return
    }

    setError(null)
    setProcesando(true)

    const { fechaISO: hoy } = fechaHoyEnZonaClub()
    const diaSemanaNum = Number(diaSemana)

    // Un horario que cruza la medianoche puede solaparse con otro del día
    // anterior o del siguiente, no solo del mismo día de la semana (bug #10).
    const { data: existentes, error: errorConsulta } = await supabase
      .from('horarios_recurrentes')
      .select('id, dia_semana, hora_inicio, duracion_minutos, vigente_desde, vigente_hasta, equipos(nombre)')
      .eq('cancha_id', canchaId)
      .in('dia_semana', [(diaSemanaNum + 6) % 7, diaSemanaNum, (diaSemanaNum + 1) % 7])
      .neq('id', horario.id)

    if (errorConsulta) {
      setProcesando(false)
      setError('No se ha podido comprobar disponibilidad: ' + errorConsulta.message)
      return
    }

    const inicioNuevo = aMinutos(hora)
    const finNuevo = inicioNuevo + duracionNum

    const conflictos = (existentes ?? []).filter((h: any) => {
      const activo = h.vigente_desde <= hoy && (!h.vigente_hasta || h.vigente_hasta >= hoy)
      if (!activo) return false
      const inicioExistente = aMinutos(h.hora_inicio.slice(0, 5))
      const finExistente = inicioExistente + (h.duracion_minutos ?? 90)
      return seSolapanHorarios(diaSemanaNum, inicioNuevo, finNuevo, h.dia_semana, inicioExistente, finExistente)
    })

    if (conflictos.length > 0) {
      setProcesando(false)
      const lista = conflictos.map((c: any) => `${c.equipos?.nombre ?? '—'} (${nombreDia(c.dia_semana)}) a las ${c.hora_inicio.slice(0, 5)}`).join(', ')
      setError(`No se puede guardar: se solapa con ${lista} en esa misma cancha.`)
      return
    }

    const entrenadorCambio = entrenadorId !== (horario.entrenador_habitual_id ?? '')

    let deshacerReasignacion = false
    if (entrenadorCambio) {
      const decision = await pedirDecision(supabase, horario.id, entrenadorId)
      if (!decision.aplicar) {
        // El admin ha cancelado el cambio del todo: no se guarda nada y se
        // vuelve a la vista normal de la fila, no se queda en edición.
        setProcesando(false)
        setEditando(false)
        return
      }
      deshacerReasignacion = decision.deshacerReasignacion
    }

    const { error } = await supabase
      .from('horarios_recurrentes')
      .update({
        dia_semana: Number(diaSemana),
        hora_inicio: hora,
        duracion_minutos: duracionNum,
        cancha_id: canchaId,
        entrenador_habitual_id: entrenadorId,
      })
      .eq('id', horario.id)

    if (error) {
      setProcesando(false)
      setError('No se ha podido guardar: ' + error.message)
      return
    }

    if (entrenadorCambio) {
      await sincronizarEntrenadorSesionDeHoy(supabase, horario.id, deshacerReasignacion)
    }

    setProcesando(false)
    setEditando(false)
    router.refresh()
  }

  async function borrar() {
    if (!confirm('¿Borrar este horario planificado? Las sesiones ya registradas no se ven afectadas.')) return
    setProcesando(true)
    setError(null)

    const { data: incidenciasResueltas, error } = await supabase.rpc('borrar_horario_recurrente', {
      p_horario_id: horario.id,
    })

    setProcesando(false)

    if (error) {
      setError('No se ha podido borrar: ' + error.message)
      return
    }

    // Si alguna sesión tenía un aviso de conflicto precisamente contra este
    // horario, la RPC ya lo ha resuelto — avisa por email de que ya no hay
    // conflicto, igual que al cancelar un entrenamiento.
    for (const fila of incidenciasResueltas ?? []) {
      fetch('/api/notificar-conflicto-resuelto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ incidenciaId: fila.incidencia_id }),
      }).catch(() => {})
    }

    router.refresh()
  }

  if (editando) {
    return (
      <div className="p-4 bg-gray-50">
        <div className="flex flex-wrap gap-2 items-end">
          <select value={diaSemana} onChange={(e) => setDiaSemana(e.target.value)} className="border border-gray-300 rounded-md px-2 py-1.5 text-sm">
            {DIAS_SEMANA.map((d) => <option key={d.valor} value={d.valor}>{d.etiqueta}</option>)}
          </select>
          <input type="time" step={60} value={hora} onChange={(e) => cambiarHoraInicio(e.target.value)} className="border border-gray-300 rounded-md px-2 py-1.5 text-sm w-28" />
          <input
            type="time"
            step={60}
            value={horaFin}
            onChange={(e) => setHoraFin(e.target.value)}
            className="border border-gray-300 rounded-md px-2 py-1.5 text-sm w-28"
            title="Hora de fin"
          />
          <select
            value={pabellonId}
            onChange={(e) => {
              const nuevoPabellonId = e.target.value
              setPabellonId(nuevoPabellonId)
              const canchas = pabellones.find((p) => p.id === nuevoPabellonId)?.canchas ?? []
              setCanchaId(canchas.length === 1 ? canchas[0].id : '')
            }}
            className="border border-gray-300 rounded-md px-2 py-1.5 text-sm"
          >
            <option value="">Pabellón…</option>
            {pabellones.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
          {canchasDelPabellon.length > 1 && (
            <select value={canchaId} onChange={(e) => setCanchaId(e.target.value)} className="border border-gray-300 rounded-md px-2 py-1.5 text-sm">
              <option value="">Cancha…</option>
              {canchasDelPabellon.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          )}
          <select value={entrenadorId} onChange={(e) => setEntrenadorId(e.target.value)} className="border border-gray-300 rounded-md px-2 py-1.5 text-sm">
            <option value="">Entrenador…</option>
            {entrenadores.map((en) => <option key={en.id} value={en.id}>{en.nombre}</option>)}
          </select>
          <button onClick={guardar} disabled={procesando} className="text-xs bg-[var(--verde-oscuro)] text-white hover:bg-[var(--verde)] transition-colors rounded-md px-3 py-2 disabled:opacity-50">
            Guardar
          </button>
          <button onClick={() => setEditando(false)} className="text-xs text-gray-500">Cancelar</button>
        </div>
        {error && <p className="text-xs text-[var(--rojo)] mt-2">{error}</p>}
        {conflicto && (
          <ModalConflictoEntrenadorHabitual nombreActual={conflicto.nombreActual} onDecision={decidir} />
        )}
      </div>
    )
  }

  const horaInicio = horario.hora_inicio.slice(0, 5)
  const duracionMin = horario.duracion_minutos ?? 90
  const horaFinTexto = minutosAHora(aMinutos(horaInicio) + duracionMin)

  return (
    <div className="p-4 flex justify-between items-center text-sm gap-3">
      <div className="w-44 shrink-0">
        <span className="block">{nombreDia(horario.dia_semana)} {horaInicio}–{horaFinTexto}</span>
        <span className="text-[10px] text-gray-400 bg-gray-100 rounded px-1.5 py-0.5 inline-block mt-1">
          {duracionMin} min
        </span>
      </div>
      <span className="text-gray-500 flex-1">{nombrePabellon}{nombreCancha ? ` · ${nombreCancha}` : ''}</span>
      <span className="text-gray-700">{nombreEntrenador}</span>
      <div className="flex gap-2 shrink-0 ml-3">
        <button onClick={() => setEditando(true)} className="text-xs text-gray-600 hover:underline">Editar</button>
        <button onClick={borrar} disabled={procesando} className="text-xs text-[var(--rojo)] hover:underline disabled:opacity-50">Borrar</button>
      </div>
    </div>
  )
}

'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { DIAS_SEMANA, nombreDia } from '@/lib/diasSemana'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { useDecisionCambioEntrenador, sincronizarEntrenadorSesionDeHoy } from '@/lib/sincronizarEntrenadorHorario'
import { useDecisionFusionHorarios } from '@/lib/decisionFusionHorarios'
import ModalConflictoEntrenadorHabitual from '@/app/admin/horarios/ModalConflictoEntrenadorHabitual'
import ModalFusionCanchas from '@/app/admin/horarios/ModalFusionCanchas'
import ModalEntrenadorFusion from '@/app/admin/horarios/ModalEntrenadorFusion'
import { comprobarSolapamientoHorarios, guardarHorarioEquipo, borrarHorarioEquipo, dividirHorarioEquipo } from './actions'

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
  fusionado_con_id: string | null
}

export default function FilaHorarioEquipo({
  horario, equipoId, equipo, pabellones, entrenadores, nombreCancha, nombrePabellon, nombreEntrenador,
  horarioPareja,
}: {
  horario: Horario
  equipoId: string
  equipo: { entrenador_principal_id: string | null; entrenador_secundario_id: string | null }
  pabellones: Pabellon[]
  entrenadores: Entrenador[]
  nombreCancha: string
  nombrePabellon: string
  nombreEntrenador: string
  // Issue #261: si este horario está fusionado (issue #259), la otra mitad
  // del par — solo para la vista NO editable ("Cancha 1 + Cancha 2") y el
  // botón "Dividir". Editar sigue operando sobre `horario` (esta mitad);
  // el entrenador se sincroniza solo si cambia (ver actions.ts).
  horarioPareja?: { nombreCancha: string } | null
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
  const { conflicto, pedirDecision, decidir } = useDecisionCambioEntrenador()
  const { propuesta, pedirDecisionFusion, decidirFusion, propuestaEntrenador, decidirEntrenadorFusion } = useDecisionFusionHorarios()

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
    const resultadoConsulta = await comprobarSolapamientoHorarios(canchaId, diaSemanaNum, horario.id, equipoId)

    if (!resultadoConsulta.ok) {
      setProcesando(false)
      setError(resultadoConsulta.error)
      return
    }
    const existentes = resultadoConsulta.existentes

    const inicioNuevo = aMinutos(hora)
    const finNuevo = inicioNuevo + duracionNum

    const conflictos = (existentes ?? []).filter((h: any) => {
      const activo = h.vigente_desde <= hoy && (!h.vigente_hasta || h.vigente_hasta >= hoy)
      if (!activo) return false
      const inicioExistente = aMinutos(h.hora_inicio.slice(0, 5))
      const finExistente = inicioExistente + (h.duracion_minutos ?? 90)
      return seSolapanHorarios(diaSemanaNum, inicioNuevo, finNuevo, h.dia_semana, inicioExistente, finExistente)
    })

    const conflictosCancha = conflictos.filter((c: any) => c.motivo === 'cancha')
    if (conflictosCancha.length > 0) {
      setProcesando(false)
      const lista = conflictosCancha.map((c: any) => `${c.equipos?.nombre ?? '—'} (${nombreDia(c.dia_semana)}) a las ${c.hora_inicio.slice(0, 5)}`).join(', ')
      setError(`No se puede guardar: se solapa con ${lista} en esa misma cancha.`)
      return
    }

    // Issue #164: el propio equipo ya tiene otro horario planificado a la
    // vez en otra cancha — no bloquea. Issue #259: con exactamente un
    // conflicto se pregunta si es un único entrenamiento fusionado; con más
    // de uno la fusión sería ambigua y se mantiene el aviso de siempre.
    // Issue #261: la pareja con la que este horario YA está fusionado no es
    // un conflicto nuevo que preguntar — sigue apareciendo aquí porque el
    // solapamiento 'equipo' es real, pero repreguntar en cada guardado sería
    // absurdo. Por defecto se conserva la fusión existente tal cual
    // (`dividirHorarioEquipo` es la única vía para deshacerla).
    const conflictosEquipo = conflictos
      .filter((c: any) => c.motivo === 'equipo')
      .filter((c: any) => c.id !== horario.fusionado_con_id)
    let fusionarConId: string | null = horario.fusionado_con_id
    let entrenadorIdFinal = entrenadorId
    if (conflictosEquipo.length === 1) {
      const decision = await pedirDecisionFusion(conflictosEquipo[0], entrenadorId)
      if (decision.decision === 'cancelar') {
        setProcesando(false)
        return
      }
      if (decision.decision === 'fusionar') {
        fusionarConId = decision.horarioParejaId
        entrenadorIdFinal = decision.entrenadorId
      }
    } else if (conflictosEquipo.length > 1) {
      const lista = conflictosEquipo.map((c: any) => `${nombreDia(c.dia_semana)} a las ${c.hora_inicio.slice(0, 5)}`).join(', ')
      const seguro = confirm(
        `Este equipo ya tiene otro horario planificado en otra cancha que se solapa: ${lista}.\n\n¿Seguro que quieres guardar igualmente este?`
      )
      if (!seguro) {
        setProcesando(false)
        return
      }
    }

    const entrenadorCambio = entrenadorIdFinal !== (horario.entrenador_habitual_id ?? '')

    let deshacerReasignacion = false
    if (entrenadorCambio) {
      const decision = await pedirDecision(horario.id, entrenadorIdFinal)
      if (!decision.aplicar) {
        // El admin ha cancelado el cambio del todo: no se guarda nada y se
        // vuelve a la vista normal de la fila, no se queda en edición.
        setProcesando(false)
        setEditando(false)
        return
      }
      deshacerReasignacion = decision.deshacerReasignacion
    }

    const resultado = await guardarHorarioEquipo(horario.id, {
      diaSemana: Number(diaSemana),
      horaInicio: hora,
      duracionMinutos: duracionNum,
      canchaId,
      entrenadorId: entrenadorIdFinal,
      fusionarConId,
    })

    if (!resultado.ok) {
      setProcesando(false)
      setError(resultado.error)
      return
    }

    if (entrenadorCambio) {
      await sincronizarEntrenadorSesionDeHoy(horario.id, deshacerReasignacion)
      // Issue #261: si sigue fusionado, la sesión de hoy de la pareja
      // también debe reflejar el mismo entrenador (se comportan como una
      // única sesión).
      if (fusionarConId) {
        await sincronizarEntrenadorSesionDeHoy(fusionarConId, deshacerReasignacion)
      }
    }

    setProcesando(false)
    setEditando(false)
    router.refresh()
  }

  async function dividir() {
    if (!confirm('¿Dividir este entrenamiento fusionado? Las dos pistas volverán a ser independientes, cada una con su propio entrenador editable por separado.')) return
    setProcesando(true)
    setError(null)

    const resultado = await dividirHorarioEquipo(horario.id)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    router.refresh()
  }

  async function borrar() {
    const mensaje = horario.fusionado_con_id
      ? '¿Borrar este entrenamiento fusionado? Se borrarán las DOS pistas. Las sesiones ya registradas no se ven afectadas.'
      : '¿Borrar este horario planificado? Las sesiones ya registradas no se ven afectadas.'
    if (!confirm(mensaje)) return
    setProcesando(true)
    setError(null)

    const resultado = await borrarHorarioEquipo(horario.id)
    if (resultado.ok && horario.fusionado_con_id) {
      await borrarHorarioEquipo(horario.fusionado_con_id)
    }

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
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
        {propuesta && <ModalFusionCanchas propuesta={propuesta} onDecision={decidirFusion} />}
        {propuestaEntrenador && (
          <ModalEntrenadorFusion
            propuesta={propuestaEntrenador}
            equipo={equipo}
            entrenadores={entrenadores}
            onDecision={decidirEntrenadorFusion}
          />
        )}
      </div>
    )
  }

  const horaInicio = horario.hora_inicio.slice(0, 5)
  const duracionMin = horario.duracion_minutos ?? 90
  const horaFinTexto = minutosAHora(aMinutos(horaInicio) + duracionMin)
  // Issue #261: un par fusionado se presenta como un único entrenamiento —
  // "Cancha 1 + Cancha 2" deja claro que son dos pistas a la vez, sin
  // hacerlas desaparecer (siguen siendo horarios/canchas independientes por
  // debajo, ver lib/db/fusionHorarios.ts).
  const nombreCanchaTexto = horarioPareja
    ? `${nombreCancha} + ${horarioPareja.nombreCancha}`
    : nombreCancha

  return (
    <div className="p-4 flex justify-between items-center text-sm gap-3">
      <div className="w-44 shrink-0">
        <span className="block">{nombreDia(horario.dia_semana)} {horaInicio}–{horaFinTexto}</span>
        <span className="text-[10px] text-gray-400 bg-gray-100 rounded px-1.5 py-0.5 inline-block mt-1">
          {duracionMin} min
        </span>
      </div>
      <span className="text-gray-500 flex-1">{nombrePabellon}{nombreCanchaTexto ? ` · ${nombreCanchaTexto}` : ''}</span>
      <span className="text-gray-700">{nombreEntrenador}</span>
      <div className="flex gap-2 shrink-0 ml-3">
        <button onClick={() => setEditando(true)} className="text-xs text-gray-600 hover:underline">Editar</button>
        {horarioPareja && (
          <button onClick={dividir} disabled={procesando} className="text-xs text-gray-600 hover:underline disabled:opacity-50">Dividir</button>
        )}
        <button onClick={borrar} disabled={procesando} className="text-xs text-[var(--rojo)] hover:underline disabled:opacity-50">Borrar</button>
      </div>
    </div>
  )
}

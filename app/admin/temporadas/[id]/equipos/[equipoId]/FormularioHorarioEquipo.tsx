'use client'

import { useState } from 'react'
import { DURACION_ENTRENAMIENTO_MAXIMA_MINUTOS } from '@/lib/duracionEntrenamiento'
import { useRouter } from 'next/navigation'
import { DIAS_SEMANA, nombreDia } from '@/lib/diasSemana'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { errorVigenciaHorario } from '@/lib/vigenciaHorario'
import { usePabellonCancha, type Pabellon } from '@/lib/pabellonCancha'
import { useDecisionFusionHorarios } from '@/lib/decisionFusionHorarios'
import ModalFusionCanchas from '@/app/admin/horarios/ModalFusionCanchas'
import ModalEntrenadorFusion from '@/app/admin/horarios/ModalEntrenadorFusion'
import ModalCompartirEntrenamiento from '@/app/admin/horarios/ModalCompartirEntrenamiento'
import { useDecisionComparticion } from '@/lib/decisionComparticionHorarios'
import { parejaCompartible } from '@/lib/comparticionHorarios'
import SelectorPabellonCancha from '@/components/ui/SelectorPabellonCancha'
import { comprobarSolapamientoHorarios, crearHorarioEquipo } from './actions'
import { useZonaClub } from '@/components/ProveedorZonaClub'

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

export default function FormularioHorarioEquipo({
  equipoId, pabellones, entrenadores, entrenadorPrincipalId, entrenadorSecundarioId, duracionPorDefectoMinutos, finTemporada,
}: {
  equipoId: string
  pabellones: Pabellon[]
  entrenadores: Entrenador[]
  entrenadorPrincipalId: string | null
  entrenadorSecundarioId: string | null
  /** Ajustes › General (feature #674): solo precarga la hora de fin. */
  duracionPorDefectoMinutos: number
  /** Feature #75: fin de la temporada del equipo (YYYY-MM-DD): fecha de fin por defecto y tope. */
  finTemporada: string
}) {
  const zona = useZonaClub()
  const [mostrar, setMostrar] = useState(false)
  const [diaSemana, setDiaSemana] = useState('')
  const [hora, setHora] = useState('')
  const [horaFin, setHoraFin] = useState('')
  const [vigenteDesde, setVigenteDesde] = useState(() => fechaHoyEnZonaClub(zona).fechaISO)
  const [vigenteHasta, setVigenteHasta] = useState(finTemporada)

  function cambiarHoraInicio(nuevaHora: string) {
    const horaAnterior = hora
    setHora(nuevaHora)

    if (!horaFin) {
      // Sin hora fin todavía: sugerimos la duración por defecto del club
      setHoraFin(minutosAHora(aMinutos(nuevaHora) + duracionPorDefectoMinutos))
    } else if (horaAnterior) {
      // Ya había una duración marcada: la mantenemos, desplazando el fin
      const duracionActual = aMinutos(horaFin) - aMinutos(horaAnterior)
      setHoraFin(minutosAHora(aMinutos(nuevaHora) + duracionActual))
    }
  }

  const { pabellonId, canchaId, cambiarPabellon, setCanchaId } = usePabellonCancha(pabellones)
  const [entrenadorId, setEntrenadorId] = useState(entrenadorPrincipalId ?? '')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()
  const { propuesta, pedirDecisionFusion, decidirFusion, propuestaEntrenador, decidirEntrenadorFusion } = useDecisionFusionHorarios()
  const { propuestaComparticion, pedirDecisionComparticion, decidirComparticion } = useDecisionComparticion()

  async function crear(evento: React.FormEvent) {
    evento.preventDefault()

    if (diaSemana === '' || !hora || !horaFin || !canchaId || !entrenadorId) {
      setError('Completa día, hora de inicio, hora de fin, pabellón/cancha y entrenador.')
      return
    }

    const errorVigencia = errorVigenciaHorario(vigenteDesde, vigenteHasta, finTemporada)
    if (errorVigencia) {
      setError(errorVigencia)
      return
    }

    const duracionNum = duracionEnMinutos(hora, horaFin)

    if (duracionNum <= 0) {
      setError('La hora de fin debe ser distinta de la hora de inicio.')
      return
    }

    if (duracionNum > DURACION_ENTRENAMIENTO_MAXIMA_MINUTOS) {
      setError('Un entrenamiento no puede durar más de 3 horas.')
      return
    }

    setError(null)
    setGuardando(true)

    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    const diaSemanaNum = Number(diaSemana)

    // Un horario que cruza la medianoche puede solaparse con otro del día
    // anterior o del siguiente, no solo del mismo día de la semana (bug #10).
    const resultadoConsulta = await comprobarSolapamientoHorarios(canchaId, diaSemanaNum, undefined, equipoId)

    if (!resultadoConsulta.ok) {
      setGuardando(false)
      setError(resultadoConsulta.error)
      return
    }
    const existentes = resultadoConsulta.existentes

    const inicioNuevo = aMinutos(hora)
    const finNuevo = inicioNuevo + duracionNum

    const conflictos = (existentes ?? []).filter((h) => {
      const activo = h.vigente_desde <= hoy && (!h.vigente_hasta || h.vigente_hasta >= hoy)
      if (!activo) return false
      const inicioExistente = aMinutos(h.hora_inicio.slice(0, 5))
      const finExistente = inicioExistente + (h.duracion_minutos ?? 90)
      return seSolapanHorarios(diaSemanaNum, inicioNuevo, finNuevo, h.dia_semana, inicioExistente, finExistente)
    })

    const conflictosCancha = conflictos.filter((c) => c.motivo === 'cancha')
    // Feature #827: coincide exactamente con el horario de otro equipo en
    // esta cancha — se pregunta si entrenan juntos (entrenamiento compartido).
    const pareja = parejaCompartible(conflictosCancha, {
      equipoId, diaSemana: diaSemanaNum, horaInicio: hora, duracionMinutos: duracionNum,
    })
    let compartirConId: string | null = null
    if (pareja) {
      const compartir = await pedirDecisionComparticion({
        horarioParejaId: pareja.id,
        equipoNombre: pareja.equipos?.nombre ?? 'Otro equipo',
        diaSemana: pareja.dia_semana,
        horaInicio: pareja.hora_inicio,
      })
      if (!compartir) {
        setGuardando(false)
        return
      }
      compartirConId = pareja.id
    } else if (conflictosCancha.length > 0) {
      setGuardando(false)
      const lista = conflictosCancha
        .map((c) => `${c.equipos?.nombre ?? '—'} (${nombreDia(c.dia_semana)}) de ${c.hora_inicio.slice(0, 5)} a ${
          minutosAHora(aMinutos(c.hora_inicio.slice(0, 5)) + (c.duracion_minutos ?? 90))
        }`)
        .join(', ')
      setError(
        `No se puede crear: se solapa con ${lista} en esa misma cancha. Cambia la hora, la duración, la cancha, o modifica primero el horario existente.`
      )
      return
    }

    // Issue #164: el propio equipo ya tiene otro horario planificado a la
    // vez en otra cancha — no bloquea (un equipo puede desdoblarse en dos
    // pistas a propósito). Issue #259: si es exactamente un conflicto, se
    // pregunta si es en realidad un único entrenamiento fusionado en dos
    // pistas; con más de uno la fusión sería ambigua y se mantiene el aviso.
    const conflictosEquipo = conflictos.filter((c) => c.motivo === 'equipo')
    let fusionarConId: string | null = null
    let entrenadorIdFinal = entrenadorId
    if (conflictosEquipo.length === 1) {
      const decision = await pedirDecisionFusion(conflictosEquipo[0], entrenadorId)
      if (decision.decision === 'cancelar') {
        setGuardando(false)
        return
      }
      if (decision.decision === 'fusionar') {
        fusionarConId = decision.horarioParejaId
        entrenadorIdFinal = decision.entrenadorId
      }
    } else if (conflictosEquipo.length > 1) {
      const lista = conflictosEquipo
        .map((c) => `${nombreDia(c.dia_semana)} de ${c.hora_inicio.slice(0, 5)} a ${
          minutosAHora(aMinutos(c.hora_inicio.slice(0, 5)) + (c.duracion_minutos ?? 90))
        }`)
        .join(', ')
      const seguro = confirm(
        `Este equipo ya tiene otro horario planificado en otra cancha que se solapa: ${lista}.\n\n¿Seguro que quieres crear igualmente este?`
      )
      if (!seguro) {
        setGuardando(false)
        return
      }
    }

    const resultado = await crearHorarioEquipo({
      equipoId,
      canchaId,
      diaSemana: Number(diaSemana),
      horaInicio: hora,
      duracionMinutos: duracionNum,
      entrenadorId: entrenadorIdFinal,
      vigenteDesde,
      vigenteHasta,
      fusionarConId,
      compartirConId,
    })

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setDiaSemana(''); setHora(''); setHoraFin(''); cambiarPabellon('')
    setVigenteDesde(fechaHoyEnZonaClub(zona).fechaISO); setVigenteHasta(finTemporada)
    setMostrar(false)
    router.refresh()
  }

  if (!mostrar) {
    return (
      <button
        onClick={() => setMostrar(true)}
        className="text-xs text-text-secondary border border-dashed border-line rounded-md px-3 py-1.5 hover:bg-marfil"
      >
        + Añadir horario planificado
      </button>
    )
  }

  return (
    <form onSubmit={crear} className="bg-marfil border border-line rounded-md p-3">
      <div className="flex flex-wrap gap-2 items-end">
        <div>
          <label className="block text-xs text-text-secondary mb-1">Día</label>
          <select value={diaSemana} onChange={(e) => setDiaSemana(e.target.value)} className="border border-line rounded-md px-2 py-1.5 text-sm">
            <option value="">Selecciona…</option>
            {DIAS_SEMANA.map((d) => <option key={d.valor} value={d.valor}>{d.etiqueta}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-xs text-text-secondary mb-1">Hora</label>
          <input type="time" step={60} value={hora} onChange={(e) => cambiarHoraInicio(e.target.value)} className="border border-line rounded-md px-2 py-1.5 text-sm w-28" />
        </div>

        <div>
          <label className="block text-xs text-text-secondary mb-1">Hora fin</label>
          <input
            type="time"
            step={60}
            value={horaFin}
            onChange={(e) => setHoraFin(e.target.value)}
            className="border border-line rounded-md px-2 py-1.5 text-sm w-28"
          />
        </div>

        <SelectorPabellonCancha
          pabellones={pabellones}
          pabellonId={pabellonId}
          canchaId={canchaId}
          onChangePabellon={cambiarPabellon}
          onChangeCancha={setCanchaId}
          variante="con-etiqueta"
          ocultarCanchaSiUnica
        />

        <div>
          <label className="block text-xs text-text-secondary mb-1">Entrenador</label>
          <select value={entrenadorId} onChange={(e) => setEntrenadorId(e.target.value)} className="border border-line rounded-md px-2 py-1.5 text-sm">
            <option value="">Selecciona…</option>
            {entrenadores.map((en) => <option key={en.id} value={en.id}>{en.nombre}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-xs text-text-secondary mb-1">Desde</label>
          <input type="date" value={vigenteDesde} onChange={(e) => setVigenteDesde(e.target.value)} className="border border-line rounded-md px-2 py-1.5 text-sm" />
        </div>

        <div>
          <label className="block text-xs text-text-secondary mb-1">Hasta</label>
          <input type="date" value={vigenteHasta} max={finTemporada} onChange={(e) => setVigenteHasta(e.target.value)} className="border border-line rounded-md px-2 py-1.5 text-sm" />
        </div>

        <button type="submit" disabled={guardando} className="text-sm bg-club text-white hover:bg-club/90 transition-colors rounded-md px-3 py-2 disabled:opacity-50">
          {guardando ? 'Comprobando…' : 'Crear'}
        </button>
        <button type="button" onClick={() => setMostrar(false)} className="text-xs text-text-secondary">
          Cancelar
        </button>
      </div>
      {entrenadorPrincipalId && (
        <p className="text-xs text-text-secondary mt-2">
          El entrenador viene sugerido por defecto según el entrenador principal del equipo — puedes cambiarlo si este horario en concreto lo lleva otra persona.
        </p>
      )}
      {error && <p className="text-xs text-danger mt-2">{error}</p>}
      {propuesta && <ModalFusionCanchas propuesta={propuesta} onDecision={decidirFusion} />}
      {propuestaComparticion && <ModalCompartirEntrenamiento propuesta={propuestaComparticion} onDecision={decidirComparticion} />}
      {propuestaEntrenador && (
        <ModalEntrenadorFusion
          propuesta={propuestaEntrenador}
          equipo={{ entrenador_principal_id: entrenadorPrincipalId, entrenador_secundario_id: entrenadorSecundarioId }}
          entrenadores={entrenadores}
          onDecision={decidirEntrenadorFusion}
        />
      )}
    </form>
  )
}

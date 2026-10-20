'use client'

import { useState } from 'react'
import { DURACION_ENTRENAMIENTO_MAXIMA_MINUTOS } from '@/lib/duracionEntrenamiento'
import { useRouter } from 'next/navigation'
import { DIAS_SEMANA, nombreDia } from '@/lib/diasSemana'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { errorVigenciaHorario, textoVigenciaHorario } from '@/lib/vigenciaHorario'
import { usePabellonCancha, type Pabellon } from '@/lib/pabellonCancha'
import { useDecisionCambioEntrenador, sincronizarEntrenadorSesionDeHoy } from '@/lib/sincronizarEntrenadorHorario'
import { useDecisionFusionHorarios } from '@/lib/decisionFusionHorarios'
import ModalConflictoEntrenadorHabitual from '@/app/admin/horarios/ModalConflictoEntrenadorHabitual'
import ModalFusionCanchas from '@/app/admin/horarios/ModalFusionCanchas'
import ModalEntrenadorFusion from '@/app/admin/horarios/ModalEntrenadorFusion'
import ModalCompartirEntrenamiento from '@/app/admin/horarios/ModalCompartirEntrenamiento'
import { useDecisionComparticion } from '@/lib/decisionComparticionHorarios'
import { canchaConPareja, parejaCompartible } from '@/lib/comparticionHorarios'
import SelectorPabellonCancha from '@/components/ui/SelectorPabellonCancha'
import { comprobarSolapamientoHorarios, guardarHorarioEquipo, borrarHorarioEquipo, dividirHorarioEquipo } from './actions'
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

type Horario = {
  id: string
  dia_semana: number
  hora_inicio: string
  duracion_minutos: number
  cancha_id: string
  entrenador_habitual_id: string | null
  fusionado_con_id: string | null
  compartido_con_id: string | null
  // Feature #75: vigencia del horario (YYYY-MM-DD); los antiguos pueden no tener fecha de fin.
  vigente_desde: string
  vigente_hasta: string | null
}

export default function FilaHorarioEquipo({
  horario, equipoId, equipo, pabellones, entrenadores, nombreCancha, nombrePabellon, nombreEntrenador,
  horarioPareja, equipoCompartido, finTemporada,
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
  // Feature #827: nombre del otro equipo si este horario es un entrenamiento compartido.
  equipoCompartido?: string | null
  /** Feature #75: fin de la temporada del equipo (YYYY-MM-DD): fecha de fin por defecto y tope. */
  finTemporada: string
}) {
  const zona = useZonaClub()
  const [editando, setEditando] = useState(false)
  const [vigenteDesde, setVigenteDesde] = useState(horario.vigente_desde)
  const [vigenteHasta, setVigenteHasta] = useState(horario.vigente_hasta ?? finTemporada)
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

  const { pabellonId, canchaId, cambiarPabellon, setCanchaId } = usePabellonCancha(pabellones, horario.cancha_id)
  const [entrenadorId, setEntrenadorId] = useState(horario.entrenador_habitual_id ?? '')
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  const router = useRouter()
  const { conflicto, pedirDecision, decidir } = useDecisionCambioEntrenador()
  const { propuesta, pedirDecisionFusion, decidirFusion, propuestaEntrenador, decidirEntrenadorFusion } = useDecisionFusionHorarios()
  const { propuestaComparticion, pedirDecisionComparticion, decidirComparticion } = useDecisionComparticion()

  async function guardar() {
    if (diaSemana === '' || !hora || !horaFin || !canchaId || !entrenadorId) {
      setError('Completa todos los campos.')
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
    setProcesando(true)

    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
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

    const conflictos = (existentes ?? []).filter((h) => {
      const activo = h.vigente_desde <= hoy && (!h.vigente_hasta || h.vigente_hasta >= hoy)
      if (!activo) return false
      const inicioExistente = aMinutos(h.hora_inicio.slice(0, 5))
      const finExistente = inicioExistente + (h.duracion_minutos ?? 90)
      return seSolapanHorarios(diaSemanaNum, inicioNuevo, finNuevo, h.dia_semana, inicioExistente, finExistente)
    })

    const conflictosCancha = conflictos.filter((c) => c.motivo === 'cancha')
    // Feature #827: si sigue coincidiendo con la pareja con la que ya
    // comparte, se conserva sin preguntar; si coincide con otro equipo, se
    // pregunta; si ya no coincide con nadie, deja de compartir.
    const pareja = parejaCompartible(conflictosCancha, {
      equipoId, diaSemana: diaSemanaNum, horaInicio: hora, duracionMinutos: duracionNum, horarioId: horario.id,
    })
    let compartirConId: string | null = null
    if (pareja && pareja.id === horario.compartido_con_id) {
      compartirConId = pareja.id
    } else if (pareja) {
      const compartir = await pedirDecisionComparticion({
        horarioParejaId: pareja.id,
        equipoNombre: pareja.equipos?.nombre ?? 'Otro equipo',
        diaSemana: pareja.dia_semana,
        horaInicio: pareja.hora_inicio,
      })
      if (!compartir) {
        setProcesando(false)
        return
      }
      compartirConId = pareja.id
    } else if (conflictosCancha.length > 0) {
      setProcesando(false)
      const lista = conflictosCancha.map((c) => `${c.equipos?.nombre ?? '—'} (${nombreDia(c.dia_semana)}) a las ${c.hora_inicio.slice(0, 5)}`).join(', ')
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
      .filter((c) => c.motivo === 'equipo')
      .filter((c) => c.id !== horario.fusionado_con_id)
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
      const lista = conflictosEquipo.map((c) => `${nombreDia(c.dia_semana)} a las ${c.hora_inicio.slice(0, 5)}`).join(', ')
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
      vigenteDesde,
      vigenteHasta,
      fusionarConId,
      compartirConId,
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
      <div className="p-4 bg-marfil">
        <div className="flex flex-wrap gap-2 items-end">
          <select value={diaSemana} onChange={(e) => setDiaSemana(e.target.value)} className="border border-line rounded-md px-2 py-1.5 text-sm">
            {DIAS_SEMANA.map((d) => <option key={d.valor} value={d.valor}>{d.etiqueta}</option>)}
          </select>
          <input type="time" step={60} value={hora} onChange={(e) => cambiarHoraInicio(e.target.value)} className="border border-line rounded-md px-2 py-1.5 text-sm w-28" />
          <input
            type="time"
            step={60}
            value={horaFin}
            onChange={(e) => setHoraFin(e.target.value)}
            className="border border-line rounded-md px-2 py-1.5 text-sm w-28"
            title="Hora de fin"
          />
          <SelectorPabellonCancha
            pabellones={pabellones}
            pabellonId={pabellonId}
            canchaId={canchaId}
            onChangePabellon={cambiarPabellon}
            onChangeCancha={setCanchaId}
            variante="sin-etiqueta"
            ocultarCanchaSiUnica
          />
          <select value={entrenadorId} onChange={(e) => setEntrenadorId(e.target.value)} className="border border-line rounded-md px-2 py-1.5 text-sm">
            <option value="">Entrenador…</option>
            {entrenadores.map((en) => <option key={en.id} value={en.id}>{en.nombre}</option>)}
          </select>
          <input
            type="date"
            value={vigenteDesde}
            onChange={(e) => setVigenteDesde(e.target.value)}
            className="border border-line rounded-md px-2 py-1.5 text-sm"
            title="Desde"
          />
          <input
            type="date"
            value={vigenteHasta}
            max={finTemporada}
            onChange={(e) => setVigenteHasta(e.target.value)}
            className="border border-line rounded-md px-2 py-1.5 text-sm"
            title="Hasta"
          />
          <button onClick={guardar} disabled={procesando} className="text-xs bg-club text-white hover:bg-club/90 transition-colors rounded-md px-3 py-2 disabled:opacity-50">
            Guardar
          </button>
          <button onClick={() => setEditando(false)} className="text-xs text-text-secondary">Cancelar</button>
        </div>
        {error && <p className="text-xs text-danger mt-2">{error}</p>}
        {conflicto && (
          <ModalConflictoEntrenadorHabitual nombreActual={conflicto.nombreActual} onDecision={decidir} />
        )}
        {propuesta && <ModalFusionCanchas propuesta={propuesta} onDecision={decidirFusion} />}
        {propuestaComparticion && <ModalCompartirEntrenamiento propuesta={propuestaComparticion} onDecision={decidirComparticion} />}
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
  const nombreCanchaTexto = canchaConPareja(
    horarioPareja ? `${nombreCancha} + ${horarioPareja.nombreCancha}` : nombreCancha,
    equipoCompartido ?? null
  )

  return (
    <div className="p-4 flex justify-between items-center text-sm gap-3">
      <div className="w-44 shrink-0">
        <span className="block">{nombreDia(horario.dia_semana)} {horaInicio}–{horaFinTexto}</span>
        <span className="text-[10px] text-text-secondary bg-line/40 rounded px-1.5 py-0.5 inline-block mt-1">
          {duracionMin} min
        </span>
        <span className="block text-[10px] text-text-secondary mt-1">
          {textoVigenciaHorario(horario.vigente_desde, horario.vigente_hasta)}
        </span>
      </div>
      <span className="text-text-secondary flex-1">{nombrePabellon}{nombreCanchaTexto ? ` · ${nombreCanchaTexto}` : ''}</span>
      <span className="text-ink">{nombreEntrenador}</span>
      <div className="flex gap-2 shrink-0 ml-3">
        <button onClick={() => setEditando(true)} className="text-xs text-text-secondary hover:underline">Editar</button>
        {horarioPareja && (
          <button onClick={dividir} disabled={procesando} className="text-xs text-text-secondary hover:underline disabled:opacity-50">Dividir</button>
        )}
        <button onClick={borrar} disabled={procesando} className="text-xs text-danger hover:underline disabled:opacity-50">Borrar</button>
      </div>
    </div>
  )
}

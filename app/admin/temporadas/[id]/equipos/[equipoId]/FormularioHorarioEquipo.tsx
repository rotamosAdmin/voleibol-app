'use client'

import { useState } from 'react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { useConfirmacion } from '@/components/ui/ModalConfirmacion'
import { DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS } from '@/lib/duracionEntrenamiento'
import { DIAS_SEMANA, nombreDia } from '@/lib/diasSemana'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { useHorasHorario, validarVigenciaYDuracion, buscarConflictosHorario } from '@/lib/formularioHorarioEquipo'
import { usePabellonCancha, type Pabellon } from '@/lib/pabellonCancha'
import { useDecisionFusionHorarios } from '@/lib/decisionFusionHorarios'
import ModalFusionCanchas from './ModalFusionCanchas'
import ModalEntrenadorFusion from './ModalEntrenadorFusion'
import ModalCompartirEntrenamiento from './ModalCompartirEntrenamiento'
import { useDecisionComparticion } from '@/lib/decisionComparticionHorarios'
import { parejaCompartible } from '@/lib/comparticionHorarios'
import SelectorPabellonCancha from '@/components/ui/SelectorPabellonCancha'
import { crearHorarioEquipo } from './horariosActions'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import { aMinutos, minutosAHora } from '@/lib/minutosHorario'

type Entrenador = { id: string; nombre: string }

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
  const { hora, setHora, horaFin, setHoraFin, cambiarHoraInicio } = useHorasHorario('', '', duracionPorDefectoMinutos)
  const [vigenteDesde, setVigenteDesde] = useState(() => fechaHoyEnZonaClub(zona).fechaISO)
  const [vigenteHasta, setVigenteHasta] = useState(finTemporada)

  const { pabellonId, canchaId, cambiarPabellon, setCanchaId } = usePabellonCancha(pabellones)
  const [entrenadorId, setEntrenadorId] = useState(entrenadorPrincipalId ?? '')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const { confirmar, modal: modalConfirmacion } = useConfirmacion()
  const { propuesta, pedirDecisionFusion, decidirFusion, propuestaEntrenador, decidirEntrenadorFusion } = useDecisionFusionHorarios()
  const { propuestaComparticion, pedirDecisionComparticion, decidirComparticion } = useDecisionComparticion()

  async function crear(evento: React.FormEvent) {
    evento.preventDefault()

    if (diaSemana === '' || !hora || !horaFin || !canchaId || !entrenadorId) {
      setError('Completa día, hora de inicio, hora de fin, pabellón/cancha y entrenador.')
      return
    }

    const validacion = validarVigenciaYDuracion(hora, horaFin, vigenteDesde, vigenteHasta, finTemporada)
    if (!validacion.ok) {
      setError(validacion.error)
      return
    }
    const duracionNum = validacion.duracionMinutos

    setError(null)
    setGuardando(true)

    const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)
    const diaSemanaNum = Number(diaSemana)

    const busqueda = await buscarConflictosHorario({ canchaId, diaSemana: diaSemanaNum, hora, duracionMinutos: duracionNum, hoy, equipoId })
    if (!busqueda.ok) {
      setGuardando(false)
      setError(busqueda.error)
      return
    }
    const conflictos = busqueda.conflictos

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
          minutosAHora(aMinutos(c.hora_inicio.slice(0, 5)) + (c.duracion_minutos ?? DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS))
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
          minutosAHora(aMinutos(c.hora_inicio.slice(0, 5)) + (c.duracion_minutos ?? DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS))
        }`)
        .join(', ')
      const seguro = await confirmar({
        mensaje: `Este equipo ya tiene otro horario planificado en otra cancha que se solapa: ${lista}.\n\n¿Seguro que quieres crear igualmente este?`,
        accion: 'Crear igualmente',
        tono: 'club',
      })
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

        <PrimaryButton type="submit" disabled={guardando}>
          {guardando ? 'Comprobando…' : 'Crear'}
        </PrimaryButton>
        <SecondaryButton type="button" onClick={() => setMostrar(false)}>
          Cancelar
        </SecondaryButton>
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
      {modalConfirmacion}
    </form>
  )
}

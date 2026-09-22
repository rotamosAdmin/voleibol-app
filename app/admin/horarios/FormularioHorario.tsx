'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { nombreDia } from '@/lib/diasSemana'
import { comprobarSolapamientoHorarios } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/actions'
import { useDecisionFusionHorarios } from '@/lib/decisionFusionHorarios'
import ModalFusionCanchas from './ModalFusionCanchas'
import ModalEntrenadorFusion from './ModalEntrenadorFusion'
import SelectoresHorario, { ValoresHorario } from './SelectoresHorario'
import { crearHorario } from './actions'

type Cancha = { id: string; nombre: string }
type Pabellon = { id: string; nombre: string; canchas: Cancha[] }
type Equipo = { id: string; nombre: string; entrenador_principal_id?: string | null; entrenador_secundario_id?: string | null }
type Entrenador = { id: string; nombre: string }

const VACIO: ValoresHorario = { equipoId: '', canchaId: '', diaSemana: '', horaInicio: '', entrenadorId: '' }

function aMinutos(horaHHMM: string): number {
  const [h, m] = horaHHMM.split(':').map(Number)
  return h * 60 + m
}

// Este formulario (a diferencia del de app/admin/temporadas/[id]/equipos/[equipoId]/, ver
// techdebt "Unificar los selectores de horarios") no recoge duración: los
// horarios creados aquí asumen los 90 minutos por defecto de la base de
// datos, así que la comprobación de solape usa ese mismo valor fijo.
const DURACION_POR_DEFECTO = 90

// Dos horarios semanales se solapan aunque tengan días de la semana
// distintos, si uno de ellos cruza la medianoche (mismo criterio que
// FormularioHorarioEquipo.tsx / FilaHorarioEquipo.tsx, bug #10).
function seSolapanHorarios(
  diaA: number, inicioA: number, finA: number,
  diaB: number, inicioB: number, finB: number
): boolean {
  const diasPorDelante = ((diaB - diaA) % 7 + 7) % 7
  if (diasPorDelante === 0) return inicioA < finB && inicioB < finA
  if (diasPorDelante === 1) return inicioA < finB + 1440 && inicioB + 1440 < finA
  if (diasPorDelante === 6) return inicioA < finB - 1440 && inicioB - 1440 < finA
  return false
}

export default function FormularioHorario({
  equipos, pabellones, entrenadores,
}: { equipos: Equipo[]; pabellones: Pabellon[]; entrenadores: Entrenador[] }) {
  const [valores, setValores] = useState<ValoresHorario>(VACIO)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()
  const { propuesta, pedirDecisionFusion, decidirFusion, propuestaEntrenador, decidirEntrenadorFusion } = useDecisionFusionHorarios()

  async function crear(evento: React.FormEvent) {
    evento.preventDefault()
    const { equipoId, canchaId, diaSemana, horaInicio, entrenadorId } = valores

    if (!equipoId || !canchaId || diaSemana === '' || !horaInicio || !entrenadorId) {
      setError('Completa equipo, pabellón/cancha, día, hora y entrenador.')
      return
    }

    setError(null)
    setGuardando(true)

    // Issue #164: el propio equipo ya tiene otro horario planificado a la
    // vez en otra cancha — no bloquea (un equipo puede desdoblarse en dos
    // pistas a propósito). Issue #259: con exactamente un conflicto se
    // pregunta si es un único entrenamiento fusionado; con más de uno la
    // fusión sería ambigua y se mantiene el aviso de siempre. Este
    // formulario no comprueba (ni antes lo hacía) el conflicto de cancha —
    // ver FormularioHorarioEquipo.tsx para ese caso, que sí bloquea.
    const diaSemanaNum = Number(diaSemana)
    const resultadoConsulta = await comprobarSolapamientoHorarios(canchaId, diaSemanaNum, undefined, equipoId)
    let fusionarConId: string | null = null
    let entrenadorIdFinal = entrenadorId
    if (resultadoConsulta.ok) {
      const inicioNuevo = aMinutos(horaInicio)
      const finNuevo = inicioNuevo + DURACION_POR_DEFECTO
      const conflictosEquipo = resultadoConsulta.existentes.filter((h) => {
        if (h.motivo !== 'equipo') return false
        const inicioExistente = aMinutos(h.hora_inicio.slice(0, 5))
        const finExistente = inicioExistente + (h.duracion_minutos ?? DURACION_POR_DEFECTO)
        return seSolapanHorarios(diaSemanaNum, inicioNuevo, finNuevo, h.dia_semana, inicioExistente, finExistente)
      })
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
        const lista = conflictosEquipo.map((c) => `${nombreDia(c.dia_semana)} a las ${c.hora_inicio.slice(0, 5)}`).join(', ')
        const seguro = confirm(
          `Este equipo ya tiene otro horario planificado en otra cancha que se solapa: ${lista}.\n\n¿Seguro que quieres crear igualmente este?`
        )
        if (!seguro) {
          setGuardando(false)
          return
        }
      }
    }

    const resultado = await crearHorario({
      equipoId,
      canchaId,
      diaSemana: Number(diaSemana),
      horaInicio,
      entrenadorId: entrenadorIdFinal,
      fusionarConId,
    })

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setValores(VACIO)
    router.refresh()
  }

  return (
    <form onSubmit={crear} className="bg-white border border-gray-200 rounded-lg p-4">
      <SelectoresHorario
        valores={valores}
        onChange={setValores}
        equipos={equipos}
        pabellones={pabellones}
        entrenadores={entrenadores}
      />
      <div className="mt-3 flex items-center gap-3">
        <button
          type="submit"
          disabled={guardando}
          className="bg-gray-900 text-white rounded-md px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {guardando ? 'Guardando…' : 'Añadir horario'}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
      {propuesta && <ModalFusionCanchas propuesta={propuesta} onDecision={decidirFusion} />}
      {propuestaEntrenador && (
        <ModalEntrenadorFusion
          propuesta={propuestaEntrenador}
          equipo={{
            entrenador_principal_id: equipos.find((eq) => eq.id === valores.equipoId)?.entrenador_principal_id ?? null,
            entrenador_secundario_id: equipos.find((eq) => eq.id === valores.equipoId)?.entrenador_secundario_id ?? null,
          }}
          entrenadores={entrenadores}
          onDecision={decidirEntrenadorFusion}
        />
      )}
    </form>
  )
}

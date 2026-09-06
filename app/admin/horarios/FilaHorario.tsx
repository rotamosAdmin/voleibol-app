'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { nombreDia } from '@/lib/diasSemana'
import { useDecisionCambioEntrenador, sincronizarEntrenadorSesionDeHoy } from '@/lib/sincronizarEntrenadorHorario'
import ModalConflictoEntrenadorHabitual from './ModalConflictoEntrenadorHabitual'
import SelectoresHorario, { ValoresHorario } from './SelectoresHorario'
import { guardarHorario, borrarHorario } from './actions'

type Cancha = { id: string; nombre: string }
type Pabellon = { id: string; nombre: string; canchas: Cancha[] }
type Equipo = { id: string; nombre: string }
type Entrenador = { id: string; nombre: string }

type Horario = {
  id: string
  dia_semana: number
  hora_inicio: string
  equipo_id: string
  cancha_id: string
  entrenador_habitual_id: string | null
  equipos: { nombre: string } | null
  canchas: { nombre: string; pabellones: { nombre: string } | null } | null
  perfiles: { nombre: string } | null
}

export default function FilaHorario({
  horario, equipos, pabellones, entrenadores,
}: { horario: Horario; equipos: Equipo[]; pabellones: Pabellon[]; entrenadores: Entrenador[] }) {
  const [editando, setEditando] = useState(false)
  const [valores, setValores] = useState<ValoresHorario>({
    equipoId: horario.equipo_id,
    canchaId: horario.cancha_id,
    diaSemana: String(horario.dia_semana),
    horaInicio: horario.hora_inicio?.slice(0, 5) ?? '',
    entrenadorId: horario.entrenador_habitual_id ?? '',
  })
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  const router = useRouter()
  const { conflicto, pedirDecision, decidir } = useDecisionCambioEntrenador()

  async function guardar() {
    const { equipoId, canchaId, diaSemana, horaInicio, entrenadorId } = valores
    if (!equipoId || !canchaId || diaSemana === '' || !horaInicio || !entrenadorId) {
      setError('Completa todos los campos.')
      return
    }
    setProcesando(true)
    setError(null)

    const entrenadorCambio = entrenadorId !== (horario.entrenador_habitual_id ?? '')

    let deshacerReasignacion = false
    if (entrenadorCambio) {
      const decision = await pedirDecision(horario.id, entrenadorId)
      if (!decision.aplicar) {
        // El admin ha cancelado el cambio del todo: no se guarda nada y se
        // vuelve a la vista normal de la fila, no se queda en edición.
        setProcesando(false)
        setEditando(false)
        return
      }
      deshacerReasignacion = decision.deshacerReasignacion
    }

    const resultado = await guardarHorario(horario.id, {
      equipoId,
      canchaId,
      diaSemana: Number(diaSemana),
      horaInicio,
      entrenadorId,
    })

    if (!resultado.ok) {
      setProcesando(false)
      setError(resultado.error)
      return
    }

    if (entrenadorCambio) {
      await sincronizarEntrenadorSesionDeHoy(horario.id, deshacerReasignacion)
    }

    setProcesando(false)
    setEditando(false)
    router.refresh()
  }

  async function borrar() {
    if (!confirm('¿Borrar este horario planificado? Las sesiones ya registradas no se verán afectadas.')) return
    setProcesando(true)
    setError(null)

    const resultado = await borrarHorario(horario.id)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    router.refresh()
  }

  if (editando) {
    return (
      <div className="p-4">
        <SelectoresHorario
          valores={valores}
          onChange={setValores}
          equipos={equipos}
          pabellones={pabellones}
          entrenadores={entrenadores}
        />
        <div className="mt-3 flex items-center gap-3">
          <button onClick={guardar} disabled={procesando} className="text-xs bg-gray-900 text-white rounded-md px-3 py-2 disabled:opacity-50">
            Guardar
          </button>
          <button onClick={() => { setEditando(false); setError(null) }} className="text-xs text-gray-500">
            Cancelar
          </button>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
        {conflicto && (
          <ModalConflictoEntrenadorHabitual nombreActual={conflicto.nombreActual} onDecision={decidir} />
        )}
      </div>
    )
  }

  return (
    <div className="p-4 flex justify-between items-center">
      <div>
        <p className="text-sm font-medium">{horario.equipos?.nombre ?? '—'}</p>
        <p className="text-xs text-gray-500 mt-0.5">
          {nombreDia(horario.dia_semana)} {horario.hora_inicio?.slice(0, 5)}
          {' · '}
          {horario.canchas?.pabellones?.nombre} {horario.canchas?.nombre ? `· ${horario.canchas.nombre}` : ''}
          {' · '}
          {horario.perfiles?.nombre ?? 'Sin entrenador asignado'}
        </p>
        {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
      </div>
      <div className="flex gap-2 shrink-0">
        <button onClick={() => setEditando(true)} className="text-xs text-gray-600 hover:underline">Editar</button>
        <button onClick={borrar} disabled={procesando} className="text-xs text-red-600 hover:underline disabled:opacity-50">Borrar</button>
      </div>
    </div>
  )
}

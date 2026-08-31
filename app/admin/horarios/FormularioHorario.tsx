'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'
import SelectoresHorario, { ValoresHorario } from './SelectoresHorario'

type Cancha = { id: string; nombre: string }
type Pabellon = { id: string; nombre: string; canchas: Cancha[] }
type Equipo = { id: string; nombre: string }
type Entrenador = { id: string; nombre: string }

const VACIO: ValoresHorario = { equipoId: '', canchaId: '', diaSemana: '', horaInicio: '', entrenadorId: '' }

export default function FormularioHorario({
  equipos, pabellones, entrenadores,
}: { equipos: Equipo[]; pabellones: Pabellon[]; entrenadores: Entrenador[] }) {
  const [valores, setValores] = useState<ValoresHorario>(VACIO)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()
  const supabase = crearClienteSupabase()

  async function crear(evento: React.FormEvent) {
    evento.preventDefault()
    const { equipoId, canchaId, diaSemana, horaInicio, entrenadorId } = valores

    if (!equipoId || !canchaId || diaSemana === '' || !horaInicio || !entrenadorId) {
      setError('Completa equipo, pabellón/cancha, día, hora y entrenador.')
      return
    }

    setError(null)
    setGuardando(true)

    const { error } = await supabase.from('horarios_recurrentes').insert({
      equipo_id: equipoId,
      cancha_id: canchaId,
      dia_semana: Number(diaSemana),
      hora_inicio: horaInicio,
      entrenador_habitual_id: entrenadorId,
    })

    setGuardando(false)

    if (error) {
      setError('No se ha podido crear el horario: ' + error.message)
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
    </form>
  )
}

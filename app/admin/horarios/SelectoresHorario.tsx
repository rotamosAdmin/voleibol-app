'use client'

import { useState, useEffect } from 'react'
import { DIAS_SEMANA } from '@/lib/diasSemana'

type Cancha = { id: string; nombre: string }
type Pabellon = { id: string; nombre: string; canchas: Cancha[] }
type Equipo = { id: string; nombre: string }
type Entrenador = { id: string; nombre: string }

export type ValoresHorario = {
  equipoId: string
  canchaId: string
  diaSemana: string
  horaInicio: string
  entrenadorId: string
}

export default function SelectoresHorario({
  valores,
  onChange,
  equipos,
  pabellones,
  entrenadores,
}: {
  valores: ValoresHorario
  onChange: (valores: ValoresHorario) => void
  equipos: Equipo[]
  pabellones: Pabellon[]
  entrenadores: Entrenador[]
}) {
  // Averigua a qué pabellón pertenece la cancha ya seleccionada (si la hay),
  // para que al editar se muestre el pabellón correcto de entrada.
  const pabellonInicial = pabellones.find((p) =>
    p.canchas.some((c) => c.id === valores.canchaId)
  )
  const [pabellonId, setPabellonId] = useState(pabellonInicial?.id ?? '')

  const canchasDelPabellon = pabellones.find((p) => p.id === pabellonId)?.canchas ?? []

  function actualizar(campo: keyof ValoresHorario, valor: string) {
    onChange({ ...valores, [campo]: valor })
  }

  // Si el pabellón elegido solo tiene una cancha, la seleccionamos sola
  useEffect(() => {
    if (canchasDelPabellon.length === 1 && valores.canchaId !== canchasDelPabellon[0].id) {
      actualizar('canchaId', canchasDelPabellon[0].id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pabellonId])

  return (
    <div className="flex flex-wrap gap-2 items-end">
      <div>
        <label className="block text-xs text-gray-600 mb-1">Equipo</label>
        <select
          value={valores.equipoId}
          onChange={(e) => actualizar('equipoId', e.target.value)}
          className="border border-gray-300 rounded-md px-3 py-2 text-sm"
        >
          <option value="">Selecciona…</option>
          {equipos.map((eq) => <option key={eq.id} value={eq.id}>{eq.nombre}</option>)}
        </select>
      </div>

      <div>
        <label className="block text-xs text-gray-600 mb-1">Pabellón</label>
        <select
          value={pabellonId}
          onChange={(e) => { setPabellonId(e.target.value); actualizar('canchaId', '') }}
          className="border border-gray-300 rounded-md px-3 py-2 text-sm"
        >
          <option value="">Selecciona…</option>
          {pabellones.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
      </div>

      {pabellonId && canchasDelPabellon.length > 1 && (
        <div>
          <label className="block text-xs text-gray-600 mb-1">Cancha</label>
          <select
            value={valores.canchaId}
            onChange={(e) => actualizar('canchaId', e.target.value)}
            className="border border-gray-300 rounded-md px-3 py-2 text-sm"
          >
            <option value="">Selecciona…</option>
            {canchasDelPabellon.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </div>
      )}

      <div>
        <label className="block text-xs text-gray-600 mb-1">Día</label>
        <select
          value={valores.diaSemana}
          onChange={(e) => actualizar('diaSemana', e.target.value)}
          className="border border-gray-300 rounded-md px-3 py-2 text-sm"
        >
          <option value="">Selecciona…</option>
          {DIAS_SEMANA.map((d) => <option key={d.valor} value={d.valor}>{d.etiqueta}</option>)}
        </select>
      </div>

      <div>
        <label className="block text-xs text-gray-600 mb-1">Hora</label>
        <input
          type="time"
          step="60"
          value={valores.horaInicio}
          onChange={(e) => actualizar('horaInicio', e.target.value)}
          className="border border-gray-300 rounded-md px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label className="block text-xs text-gray-600 mb-1">Entrenador habitual</label>
        <select
          value={valores.entrenadorId}
          onChange={(e) => actualizar('entrenadorId', e.target.value)}
          className="border border-gray-300 rounded-md px-3 py-2 text-sm"
        >
          <option value="">Selecciona…</option>
          {entrenadores.map((en) => <option key={en.id} value={en.id}>{en.nombre}</option>)}
        </select>
      </div>
    </div>
  )
}

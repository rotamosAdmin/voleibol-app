'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'

export default function FormularioPabellon() {
  const [nombre, setNombre] = useState('')
  const [direccion, setDireccion] = useState('')
  const [numeroCanchas, setNumeroCanchas] = useState<1 | 2>(1)
  const [v4000Pista1, setV4000Pista1] = useState('')
  const [v5000Pista1, setV5000Pista1] = useState('')
  const [v4000Pista2, setV4000Pista2] = useState('')
  const [v5000Pista2, setV5000Pista2] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()
  const supabase = crearClienteSupabase()

  async function crearPabellon(evento: React.FormEvent) {
    evento.preventDefault()

    if (!nombre.trim()) {
      setError('El nombre del pabellón es obligatorio.')
      return
    }

    setError(null)
    setGuardando(true)

    const { data: pabellon, error: errorPabellon } = await supabase
      .from('pabellones')
      .insert({ nombre: nombre.trim(), direccion: direccion.trim() || null })
      .select('id')
      .single()

    if (errorPabellon || !pabellon) {
      setGuardando(false)
      setError('No se ha podido crear el pabellón: ' + errorPabellon?.message)
      return
    }

    const canchasACrear =
      numeroCanchas === 1
        ? [{
            pabellon_id: pabellon.id, nombre: 'Pista única',
            balones_v4000: Number(v4000Pista1) || 0,
            balones_v5000: Number(v5000Pista1) || 0,
          }]
        : [
            {
              pabellon_id: pabellon.id, nombre: 'Pista 1',
              balones_v4000: Number(v4000Pista1) || 0,
              balones_v5000: Number(v5000Pista1) || 0,
            },
            {
              pabellon_id: pabellon.id, nombre: 'Pista 2',
              balones_v4000: Number(v4000Pista2) || 0,
              balones_v5000: Number(v5000Pista2) || 0,
            },
          ]

    const { error: errorCanchas } = await supabase.from('canchas').insert(canchasACrear)

    setGuardando(false)

    if (errorCanchas) {
      setError('El pabellón se creó, pero hubo un problema creando las canchas: ' + errorCanchas.message)
      return
    }

    setNombre('')
    setDireccion('')
    setNumeroCanchas(1)
    setV4000Pista1(''); setV5000Pista1(''); setV4000Pista2(''); setV5000Pista2('')
    router.refresh()
  }

  return (
    <form
      onSubmit={crearPabellon}
      className="bg-white border border-[#DCEAD1] rounded-xl p-4"
    >
      <div className="flex flex-wrap gap-3 items-end mb-3">
        <div>
          <label className="block text-xs text-gray-600 mb-1">Nombre del pabellón</label>
          <input
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Pabellón Norte"
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs text-gray-600 mb-1">Dirección (opcional)</label>
          <input
            value={direccion}
            onChange={(e) => setDireccion(e.target.value)}
            placeholder="Calle Mayor, 1"
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs text-gray-600 mb-1">Número de canchas</label>
          <select
            value={numeroCanchas}
            onChange={(e) => setNumeroCanchas(Number(e.target.value) as 1 | 2)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
          >
            <option value={1}>1 cancha</option>
            <option value={2}>2 canchas</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap gap-4 items-end mb-3">
        <div className="flex gap-2 items-end">
          <div>
            <label className="block text-xs text-gray-600 mb-1">
              {numeroCanchas === 1 ? 'Balones V4000' : 'Pista 1 · V4000'}
            </label>
            <input
              type="number" min={0} value={v4000Pista1} onChange={(e) => setV4000Pista1(e.target.value)}
              placeholder="0" className="border border-gray-300 rounded-lg px-3 py-2 text-sm w-20"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-600 mb-1">
              {numeroCanchas === 1 ? 'Balones V5000 (opcional)' : 'Pista 1 · V5000'}
            </label>
            <input
              type="number" min={0} value={v5000Pista1} onChange={(e) => setV5000Pista1(e.target.value)}
              placeholder="0" className="border border-gray-300 rounded-lg px-3 py-2 text-sm w-20"
            />
          </div>
        </div>

        {numeroCanchas === 2 && (
          <div className="flex gap-2 items-end">
            <div>
              <label className="block text-xs text-gray-600 mb-1">Pista 2 · V4000</label>
              <input
                type="number" min={0} value={v4000Pista2} onChange={(e) => setV4000Pista2(e.target.value)}
                placeholder="0" className="border border-gray-300 rounded-lg px-3 py-2 text-sm w-20"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-600 mb-1">Pista 2 · V5000</label>
              <input
                type="number" min={0} value={v5000Pista2} onChange={(e) => setV5000Pista2(e.target.value)}
                placeholder="0" className="border border-gray-300 rounded-lg px-3 py-2 text-sm w-20"
              />
            </div>
          </div>
        )}
      </div>

      <p className="text-xs text-gray-400 mb-3">
        Los balones V5000 solo se usan con equipos de liga Nacional — déjalo en 0 si esta cancha no aplica.
      </p>

      <button
        type="submit"
        disabled={guardando}
        className="bg-[var(--verde-oscuro)] text-white hover:bg-[var(--verde)] transition-colors rounded-md px-4 py-2 text-sm font-medium disabled:opacity-50"
      >
        {guardando ? 'Guardando…' : 'Añadir pabellón'}
      </button>

      {error && <p className="text-sm text-[var(--rojo)] w-full mt-2">{error}</p>}
    </form>
  )
}

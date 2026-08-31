'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'
import { TIPOS_LIGA, CATEGORIAS, GENEROS } from '@/lib/clasificacionEquipos'

export default function FormularioEquipo() {
  const [nombre, setNombre] = useState('')
  const [tipoLiga, setTipoLiga] = useState('')
  const [categoria, setCategoria] = useState('')
  const [genero, setGenero] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const router = useRouter()
  const supabase = crearClienteSupabase()

  async function crearEquipo(evento: React.FormEvent) {
    evento.preventDefault()

    if (!nombre.trim() || !tipoLiga || !categoria || !genero) {
      setError('Completa nombre, tipo de liga, categoría y género.')
      return
    }

    setError(null)
    setGuardando(true)

    const { error } = await supabase.from('equipos').insert({
      nombre: nombre.trim(),
      tipo_liga: tipoLiga,
      categoria,
      genero,
    })

    setGuardando(false)

    if (error) {
      setError(
        error.code === '23505'
          ? 'Ya existe un equipo con ese nombre. Elige uno distinto.'
          : 'No se ha podido crear el equipo: ' + error.message
      )
      return
    }

    setNombre(''); setTipoLiga(''); setCategoria(''); setGenero('')
    router.refresh()
  }

  return (
    <form
      onSubmit={crearEquipo}
      className="bg-white border border-[#DCEAD1] rounded-xl p-4 flex flex-wrap gap-3 items-end"
    >
      <div>
        <label className="block text-xs text-gray-600 mb-1">Nombre del equipo</label>
        <input
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Infantil femenino A"
          className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label className="block text-xs text-gray-600 mb-1">Tipo de liga</label>
        <select value={tipoLiga} onChange={(e) => setTipoLiga(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
          <option value="">Selecciona…</option>
          {TIPOS_LIGA.map((t) => <option key={t.valor} value={t.valor}>{t.etiqueta}</option>)}
        </select>
      </div>

      <div>
        <label className="block text-xs text-gray-600 mb-1">Categoría</label>
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
          <option value="">Selecciona…</option>
          {CATEGORIAS.map((c) => <option key={c.valor} value={c.valor}>{c.etiqueta}</option>)}
        </select>
      </div>

      <div>
        <label className="block text-xs text-gray-600 mb-1">Género</label>
        <select value={genero} onChange={(e) => setGenero(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
          <option value="">Selecciona…</option>
          {GENEROS.map((g) => <option key={g.valor} value={g.valor}>{g.etiqueta}</option>)}
        </select>
      </div>

      <button
        type="submit"
        disabled={guardando}
        className="bg-[var(--verde-oscuro)] text-white hover:bg-[var(--verde)] transition-colors rounded-md px-4 py-2 text-sm font-medium disabled:opacity-50"
      >
        {guardando ? 'Guardando…' : 'Añadir equipo'}
      </button>

      {error && <p className="text-sm text-[var(--rojo)] w-full">{error}</p>}
      <p className="text-xs text-gray-400 w-full">
        El entrenador principal y el segundo se asignan después, desde la ficha del equipo.
      </p>
    </form>
  )
}

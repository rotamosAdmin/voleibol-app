'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { crearClienteSupabase } from '@/lib/supabaseClient'
import { mensajeErrorBorrado } from '@/lib/erroresSupabase'
import { TIPOS_LIGA, CATEGORIAS, GENEROS, etiquetaDe, claseTipoLiga } from '@/lib/clasificacionEquipos'

type Equipo = {
  id: string
  nombre: string
  tipo_liga: string | null
  categoria: string | null
  genero: string | null
  entrenador_principal: { nombre: string } | null
  entrenador_secundario: { nombre: string } | null
}

export default function FilaEquipo({ equipo }: { equipo: Equipo }) {
  const [editando, setEditando] = useState(false)
  const [nombre, setNombre] = useState(equipo.nombre)
  const [tipoLiga, setTipoLiga] = useState(equipo.tipo_liga ?? '')
  const [categoria, setCategoria] = useState(equipo.categoria ?? '')
  const [genero, setGenero] = useState(equipo.genero ?? '')
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  const router = useRouter()
  const supabase = crearClienteSupabase()

  async function guardar() {
    if (!nombre.trim() || !tipoLiga || !categoria || !genero) {
      setError('Completa nombre, tipo de liga, categoría y género.')
      return
    }
    setProcesando(true)
    setError(null)

    const { error } = await supabase
      .from('equipos')
      .update({ nombre: nombre.trim(), tipo_liga: tipoLiga, categoria, genero })
      .eq('id', equipo.id)

    setProcesando(false)

    if (error) {
      setError(
        error.code === '23505'
          ? 'Ya existe otro equipo con ese nombre. Elige uno distinto.'
          : 'No se ha podido guardar: ' + error.message
      )
      return
    }

    setEditando(false)
    router.refresh()
  }

  async function borrar() {
    if (!confirm(`¿Borrar el equipo "${equipo.nombre}"? Esta acción no se puede deshacer.`)) return
    setProcesando(true)
    setError(null)

    const { error } = await supabase.from('equipos').delete().eq('id', equipo.id)

    setProcesando(false)

    if (error) {
      setError(mensajeErrorBorrado(error, equipo.nombre))
      return
    }
    router.refresh()
  }

  if (editando) {
    return (
      <div className="p-4">
        <div className="flex flex-wrap gap-2 items-end">
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm" />
          <select value={tipoLiga} onChange={(e) => setTipoLiga(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm">
            <option value="">Tipo de liga…</option>
            {TIPOS_LIGA.map((t) => <option key={t.valor} value={t.valor}>{t.etiqueta}</option>)}
          </select>
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm">
            <option value="">Categoría…</option>
            {CATEGORIAS.map((c) => <option key={c.valor} value={c.valor}>{c.etiqueta}</option>)}
          </select>
          <select value={genero} onChange={(e) => setGenero(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm">
            <option value="">Género…</option>
            {GENEROS.map((g) => <option key={g.valor} value={g.valor}>{g.etiqueta}</option>)}
          </select>
          <button onClick={guardar} disabled={procesando} className="text-xs bg-[var(--verde-oscuro)] text-white hover:bg-[var(--verde)] transition-colors rounded-md px-3 py-2 disabled:opacity-50">
            Guardar
          </button>
          <button
            onClick={() => {
              setEditando(false); setError(null)
              setNombre(equipo.nombre); setTipoLiga(equipo.tipo_liga ?? '')
              setCategoria(equipo.categoria ?? ''); setGenero(equipo.genero ?? '')
            }}
            className="text-xs text-gray-500 px-2"
          >
            Cancelar
          </button>
        </div>
        <p className="text-xs text-gray-400 mt-2">
          El entrenador principal y el segundo se editan desde la ficha del equipo (pulsa su nombre).
        </p>
        {error && <p className="text-xs text-[var(--rojo)] mt-2">{error}</p>}
      </div>
    )
  }

  const sinClasificar = !equipo.tipo_liga || !equipo.categoria || !equipo.genero

  return (
    <div className="p-4 flex justify-between items-center">
      <div>
        <Link href={`/admin/equipos/${equipo.id}`} className="text-sm font-medium hover:underline">
          {equipo.nombre}
        </Link>
        <div className="flex gap-1.5 mt-1 flex-wrap">
          <span className={`text-xs rounded-md px-2 py-0.5 ${claseTipoLiga(equipo.tipo_liga)}`}>
            {etiquetaDe(TIPOS_LIGA, equipo.tipo_liga)}
          </span>
          <span className="text-xs bg-gray-100 text-gray-600 rounded-md px-2 py-0.5">{etiquetaDe(CATEGORIAS, equipo.categoria)}</span>
          <span className="text-xs bg-gray-100 text-gray-600 rounded-md px-2 py-0.5">{etiquetaDe(GENEROS, equipo.genero)}</span>
          {sinClasificar && <span className="text-xs bg-red-50 text-[var(--rojo)] rounded-md px-2 py-0.5">Faltan datos por rellenar</span>}
        </div>
        <p className="text-xs text-gray-500 mt-1">
          {equipo.entrenador_principal?.nombre ?? 'Sin entrenador principal'}
          {equipo.entrenador_secundario?.nombre && ` · 2º: ${equipo.entrenador_secundario.nombre}`}
        </p>
        {error && <p className="text-xs text-[var(--rojo)] mt-1">{error}</p>}
      </div>
      <div className="flex gap-2 shrink-0">
        <button onClick={() => setEditando(true)} className="text-xs text-gray-600 hover:underline">Editar</button>
        <button onClick={borrar} disabled={procesando} className="text-xs text-[var(--rojo)] hover:underline disabled:opacity-50">Borrar</button>
      </div>
    </div>
  )
}

'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'

type Entrenador = { id: string; nombre: string; email: string; activo: boolean }

export default function FilaEntrenador({ entrenador }: { entrenador: Entrenador }) {
  const [editando, setEditando] = useState(false)
  const [nombre, setNombre] = useState(entrenador.nombre)
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  const [enlaceEnviado, setEnlaceEnviado] = useState(false)
  const router = useRouter()
  const supabase = crearClienteSupabase()

  async function guardarNombre() {
    if (!nombre.trim()) return
    setProcesando(true)
    const { error } = await supabase.from('perfiles').update({ nombre: nombre.trim() }).eq('id', entrenador.id)
    setProcesando(false)

    if (error) {
      setError(
        error.code === '23505'
          ? 'Ya existe otra persona con ese nombre. Elige uno distinto.'
          : 'No se ha podido guardar: ' + error.message
      )
      return
    }
    setEditando(false)
    router.refresh()
  }

  async function alternarActivo() {
    setProcesando(true)
    const { error } = await supabase
      .from('perfiles')
      .update({ activo: !entrenador.activo })
      .eq('id', entrenador.id)
    setProcesando(false)

    if (error) {
      setError('No se ha podido actualizar: ' + error.message)
      return
    }
    router.refresh()
  }

  async function enviarEnlaceContrasena() {
    setProcesando(true)
    setError(null)

    const { error } = await supabase.auth.resetPasswordForEmail(entrenador.email, {
      redirectTo: `${window.location.origin}/restablecer-contrasena`,
    })

    setProcesando(false)

    if (error) {
      setError('No se ha podido enviar el enlace: ' + error.message)
      return
    }
    setEnlaceEnviado(true)
    setTimeout(() => setEnlaceEnviado(false), 5000)
  }

  return (
    <div className="p-4 flex justify-between items-center">
      <div className="flex items-center gap-3">
        <div
          className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-medium shrink-0 ${
            entrenador.activo ? 'bg-blue-50 text-blue-700' : 'bg-gray-100 text-gray-400'
          }`}
        >
          {entrenador.nombre.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
        </div>
        <div>
          {editando ? (
            <div className="flex items-center gap-2">
              <input
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                autoFocus
                className="border border-gray-300 rounded-lg px-2 py-1 text-sm"
              />
              <button onClick={guardarNombre} className="text-xs text-gray-900">Guardar</button>
              <button onClick={() => { setEditando(false); setNombre(entrenador.nombre) }} className="text-xs text-gray-400">
                Cancelar
              </button>
            </div>
          ) : (
            <p className={`text-sm font-medium ${!entrenador.activo && 'text-gray-400'}`}>{entrenador.nombre}</p>
          )}
          <p className="text-xs text-gray-500">{entrenador.email}</p>
          {error && <p className="text-xs text-[var(--rojo)] mt-1">{error}</p>}
          {enlaceEnviado && <p className="text-xs text-[var(--verde-oscuro)] mt-1">Enlace enviado por email.</p>}
        </div>
      </div>

      <div className="flex gap-3 items-center shrink-0">
        {!editando && (
          <button onClick={() => setEditando(true)} className="text-xs text-gray-600 hover:underline">
            Editar nombre
          </button>
        )}
        <button
          onClick={enviarEnlaceContrasena}
          disabled={procesando}
          className="text-xs text-gray-600 hover:underline disabled:opacity-50"
        >
          Restablecer contraseña
        </button>
        <button
          onClick={alternarActivo}
          disabled={procesando}
          className={`text-xs hover:underline disabled:opacity-50 ${entrenador.activo ? 'text-[var(--rojo)]' : 'text-[var(--verde-oscuro)]'}`}
        >
          {entrenador.activo ? 'Desactivar' : 'Reactivar'}
        </button>
      </div>
    </div>
  )
}

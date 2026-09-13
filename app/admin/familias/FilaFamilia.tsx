'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import {
  actualizarNombreFamilia,
  alternarActivoFamilia,
  enviarEnlaceRestablecerContrasenaFamilia,
} from './actions'

type Familia = { id: string; nombre: string; email: string; activo: boolean; hijos: string[] }

export default function FilaFamilia({ familia }: { familia: Familia }) {
  const [editando, setEditando] = useState(false)
  const [nombre, setNombre] = useState(familia.nombre)
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  const [enlaceEnviado, setEnlaceEnviado] = useState(false)
  const router = useRouter()

  async function guardarNombre() {
    if (!nombre.trim()) return
    setProcesando(true)
    const resultado = await actualizarNombreFamilia(familia.id, nombre)
    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    setEditando(false)
    router.refresh()
  }

  async function alternarActivo() {
    setProcesando(true)
    const resultado = await alternarActivoFamilia(familia.id, !familia.activo)
    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    router.refresh()
  }

  async function enviarEnlaceContrasena() {
    setProcesando(true)
    setError(null)

    const resultado = await enviarEnlaceRestablecerContrasenaFamilia(familia.email)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    setEnlaceEnviado(true)
    setTimeout(() => setEnlaceEnviado(false), 5000)
  }

  return (
    <div className="flex items-center justify-between p-4">
      <div className="min-w-0">
        {editando ? (
          <div className="flex items-center gap-2">
            <input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              autoFocus
              className="h-9 rounded-lg border border-line px-2 text-sm font-body focus:border-club focus:outline-none"
            />
            <button onClick={guardarNombre} className="text-xs font-body text-ink">Guardar</button>
            <button
              onClick={() => { setEditando(false); setNombre(familia.nombre) }}
              className="text-xs font-body text-text-secondary"
            >
              Cancelar
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-medium font-body text-ink">{familia.nombre}</p>
            {!familia.activo && <StatusBadge label="Inactivo" tono="neutral" />}
          </div>
        )}
        <p className="truncate text-xs font-body text-text-secondary">{familia.email}</p>
        {familia.hijos.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {familia.hijos.map((hijo) => (
              <StatusBadge key={hijo} label={hijo} />
            ))}
          </div>
        )}
        {error && <p className="mt-1 text-xs font-body text-danger">{error}</p>}
        {enlaceEnviado && <p className="mt-1 text-xs font-body text-success">Enlace enviado por email.</p>}
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {!editando && (
          <button onClick={() => setEditando(true)} className="text-xs font-body text-text-secondary hover:underline">
            Editar nombre
          </button>
        )}
        <SecondaryButton type="button" onClick={enviarEnlaceContrasena} disabled={procesando} className="h-9 px-3 text-xs">
          Restablecer contraseña
        </SecondaryButton>
        <button
          onClick={alternarActivo}
          disabled={procesando}
          className={`text-xs font-body hover:underline disabled:opacity-50 ${
            familia.activo ? 'text-danger' : 'text-success'
          }`}
        >
          {familia.activo ? 'Desactivar' : 'Reactivar'}
        </button>
      </div>
    </div>
  )
}

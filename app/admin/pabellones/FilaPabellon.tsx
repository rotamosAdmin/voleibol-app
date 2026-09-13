'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import StatusBadge from '@/components/ui/StatusBadge'
import { actualizarPabellon, borrarPabellon, cerrarPabellon, reabrirPabellon } from './actions'
import FormularioCancha from './FormularioCancha'
import FormularioCierre from './FormularioCierre'
import FilaCancha from './FilaCancha'

type Cancha = {
  id: string
  nombre: string
  balones_v4000: number
  balones_v5000: number
  disponiblesV4000: number
  disponiblesV5000: number
  disponible: boolean
  cierre_fecha_fin: string | null
  efectivamenteDisponible: boolean
}
type Pabellon = {
  id: string
  nombre: string
  direccion: string | null
  disponible: boolean
  cierre_fecha_fin: string | null
  canchas: Cancha[]
}

export default function FilaPabellon({ pabellon }: { pabellon: Pabellon }) {
  const [editando, setEditando] = useState(false)
  const [nombre, setNombre] = useState(pabellon.nombre)
  const [direccion, setDireccion] = useState(pabellon.direccion ?? '')
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  const [mostrandoCierre, setMostrandoCierre] = useState(false)
  const router = useRouter()

  async function reabrir() {
    setProcesando(true)
    setError(null)
    const resultado = await reabrirPabellon(pabellon.id)
    setProcesando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    router.refresh()
  }

  async function guardar() {
    if (!nombre.trim()) {
      setError('El nombre no puede quedar vacío.')
      return
    }
    setProcesando(true)
    setError(null)

    const resultado = await actualizarPabellon(pabellon.id, nombre, direccion)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setEditando(false)
    router.refresh()
  }

  async function borrar() {
    if (!confirm(`¿Borrar el pabellón "${pabellon.nombre}" y sus canchas? Esta acción no se puede deshacer.`)) return

    setProcesando(true)
    setError(null)

    const resultado = await borrarPabellon(pabellon.id, pabellon.nombre)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    router.refresh()
  }

  return (
    <div className="bg-white border border-[#DCEAD1] rounded-xl p-4">
      {editando ? (
        <div className="flex flex-wrap gap-2 items-end mb-2">
          <input
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
          />
          <input
            value={direccion}
            onChange={(e) => setDireccion(e.target.value)}
            placeholder="Dirección"
            className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
          />
          <button onClick={guardar} disabled={procesando} className="text-xs bg-[var(--verde-oscuro)] text-white hover:bg-[var(--verde)] transition-colors rounded-md px-3 py-2 disabled:opacity-50">
            Guardar
          </button>
          <button
            onClick={() => { setEditando(false); setError(null); setNombre(pabellon.nombre); setDireccion(pabellon.direccion ?? '') }}
            className="text-xs text-gray-500 px-2"
          >
            Cancelar
          </button>
        </div>
      ) : (
        <div className="flex justify-between items-start mb-2">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-sm font-medium">{pabellon.nombre}</p>
              {!pabellon.disponible && (
                <StatusBadge
                  label={pabellon.cierre_fecha_fin ? `Cerrado hasta ${pabellon.cierre_fecha_fin}` : 'Cerrado'}
                  tono="error"
                />
              )}
            </div>
            {pabellon.direccion && <p className="text-xs text-gray-500">{pabellon.direccion}</p>}
          </div>
          <div className="flex gap-2 shrink-0">
            <button onClick={() => setEditando(true)} className="text-xs text-gray-600 hover:underline">
              Editar
            </button>
            {pabellon.disponible ? (
              <button onClick={() => setMostrandoCierre(true)} className="text-xs text-[var(--rojo)] hover:underline">
                Marcar no disponible
              </button>
            ) : (
              <button onClick={reabrir} disabled={procesando} className="text-xs text-[var(--verde-oscuro)] hover:underline disabled:opacity-50">
                Reabrir
              </button>
            )}
            <button onClick={borrar} disabled={procesando} className="text-xs text-[var(--rojo)] hover:underline disabled:opacity-50">
              Borrar
            </button>
          </div>
        </div>
      )}

      {mostrandoCierre && (
        <FormularioCierre
          titulo={`Cerrar ${pabellon.nombre}`}
          alConfirmar={(motivo, fechaFin) => cerrarPabellon(pabellon.id, motivo, fechaFin)}
          onExito={() => {
            setMostrandoCierre(false)
            router.refresh()
          }}
          onCerrar={() => setMostrandoCierre(false)}
        />
      )}

      {error && <p className="text-xs text-[var(--rojo)] mb-2">{error}</p>}

      <div className="flex flex-wrap gap-4 mt-2">
        {pabellon.canchas.map((cancha) => (
          <FilaCancha key={cancha.id} cancha={cancha} />
        ))}
      </div>

      <div className="mt-3">
        <FormularioCancha pabellonId={pabellon.id} />
      </div>
    </div>
  )
}

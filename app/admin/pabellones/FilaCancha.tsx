'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import StatusBadge from '@/components/ui/StatusBadge'
import { actualizarBalonesCancha, actualizarCancha, borrarCancha, cerrarCancha, reabrirCancha } from './actions'
import FormularioCierre from './FormularioCierre'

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

// `soloLectura` (feature #603): sin ninguna acción. `soloBalones` (feature
// #604, junto a `soloLectura`): solo "Editar", con el nombre bloqueado —
// el responsable de material cambia el inventario de balones y nada más.
export default function FilaCancha({
  cancha,
  soloLectura = false,
  soloBalones = false,
}: {
  cancha: Cancha
  soloLectura?: boolean
  soloBalones?: boolean
}) {
  const [editando, setEditando] = useState(false)
  const [nombre, setNombre] = useState(cancha.nombre)
  const [v4000, setV4000] = useState(String(cancha.balones_v4000))
  const [v5000, setV5000] = useState(String(cancha.balones_v5000))
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [mostrandoCierre, setMostrandoCierre] = useState(false)
  const [procesandoCierre, setProcesandoCierre] = useState(false)
  const router = useRouter()

  async function reabrir() {
    setProcesandoCierre(true)
    setError(null)
    const resultado = await reabrirCancha(cancha.id)
    setProcesandoCierre(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    router.refresh()
  }

  async function guardar() {
    if (!nombre.trim()) {
      setError('Ponle un nombre a la cancha.')
      return
    }
    setGuardando(true)
    setError(null)

    const resultado = soloBalones
      ? await actualizarBalonesCancha(cancha.id, Number(v4000) || 0, Number(v5000) || 0)
      : await actualizarCancha(cancha.id, nombre, Number(v4000) || 0, Number(v5000) || 0)

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    setEditando(false)
    router.refresh()
  }

  function cancelar() {
    setEditando(false)
    setError(null)
    setNombre(cancha.nombre)
    setV4000(String(cancha.balones_v4000))
    setV5000(String(cancha.balones_v5000))
  }

  async function borrar() {
    if (!confirm(`¿Borrar la cancha "${cancha.nombre}"?`)) return
    const resultado = await borrarCancha(cancha.id, cancha.nombre)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    router.refresh()
  }

  const tieneV5000 = cancha.balones_v5000 > 0
  const pocosV4000 = cancha.disponiblesV4000 < cancha.balones_v4000
  const pocosV5000 = cancha.disponiblesV5000 < cancha.balones_v5000

  if (editando) {
    return (
      <div className="border border-club bg-club/10 rounded-lg p-3 w-56">
        <label className="block text-[10px] font-medium text-text-secondary mb-1">Nombre de la cancha</label>
        <input
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          autoFocus={!soloBalones}
          disabled={soloBalones}
          className="w-full border border-line rounded-md px-2 py-1.5 text-sm mb-2 bg-surface disabled:opacity-50"
        />

        <div className="flex gap-2 mb-2">
          <div className="flex-1">
            <label className="block text-[10px] font-medium text-text-secondary mb-1">Balones V4000</label>
            <input
              type="number"
              min={0}
              value={v4000}
              onChange={(e) => setV4000(e.target.value)}
              className="w-full border border-line rounded-md px-2 py-1.5 text-sm bg-surface"
            />
          </div>
          <div className="flex-1">
            <label className="block text-[10px] font-medium text-text-secondary mb-1">Balones V5000</label>
            <input
              type="number"
              min={0}
              value={v5000}
              onChange={(e) => setV5000(e.target.value)}
              className="w-full border border-line rounded-md px-2 py-1.5 text-sm bg-surface"
            />
          </div>
        </div>

        {error && <p className="text-xs text-danger mb-2">{error}</p>}

        <div className="flex gap-2">
          <button
            onClick={guardar}
            disabled={guardando}
            className="text-xs bg-club text-white rounded-md px-3 py-1.5 hover:bg-club/90 transition-colors disabled:opacity-50"
          >
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
          <button onClick={cancelar} className="text-xs text-text-secondary px-2">
            Cancelar
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="border border-line rounded-lg p-3 w-56">
      <div className="flex justify-between items-start mb-1.5">
        <p className="text-sm font-medium">{cancha.nombre}</p>
        {!soloLectura && (
          <button
            onClick={borrar}
            className="text-text-secondary hover:text-danger text-xs shrink-0"
            aria-label={`Borrar ${cancha.nombre}`}
            title="Borrar cancha"
          >
            ✕
          </button>
        )}
      </div>

      {!cancha.efectivamenteDisponible && (
        <div className="mb-1.5">
          <StatusBadge
            label={cancha.disponible ? 'Cerrado (pabellón)' : cancha.cierre_fecha_fin ? `Cerrado hasta ${cancha.cierre_fecha_fin}` : 'Cerrado'}
            tono="error"
          />
        </div>
      )}

      <p className={`text-xs ${pocosV4000 ? 'text-danger' : 'text-text-secondary'}`}>
        V4000: {cancha.disponiblesV4000} disponibles <span className="text-text-secondary">(de {cancha.balones_v4000})</span>
      </p>
      {tieneV5000 && (
        <p className={`text-xs ${pocosV5000 ? 'text-danger' : 'text-text-secondary'}`}>
          V5000: {cancha.disponiblesV5000} disponibles <span className="text-text-secondary">(de {cancha.balones_v5000})</span>
        </p>
      )}

      {error && <p className="text-xs text-danger mt-1">{error}</p>}

      {soloLectura && soloBalones && (
        <div className="flex items-center gap-3 mt-2">
          <button onClick={() => setEditando(true)} className="text-xs text-club font-medium hover:underline">
            Editar balones
          </button>
        </div>
      )}

      {!soloLectura && (
        <div className="flex items-center gap-3 mt-2">
          <button
            onClick={() => setEditando(true)}
            className="text-xs text-club font-medium hover:underline"
          >
            Editar
          </button>
          {cancha.disponible ? (
            <button onClick={() => setMostrandoCierre(true)} className="text-xs text-danger hover:underline">
              Marcar no disponible
            </button>
          ) : (
            <button onClick={reabrir} disabled={procesandoCierre} className="text-xs text-club hover:underline disabled:opacity-50">
              Reabrir
            </button>
          )}
        </div>
      )}

      {mostrandoCierre && (
        <FormularioCierre
          titulo={`Cerrar ${cancha.nombre}`}
          alConfirmar={(motivo, fechaFin) => cerrarCancha(cancha.id, motivo, fechaFin)}
          onExito={() => {
            setMostrandoCierre(false)
            router.refresh()
          }}
          onCerrar={() => setMostrandoCierre(false)}
        />
      )}
    </div>
  )
}

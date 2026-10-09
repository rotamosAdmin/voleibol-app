'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import StatusBadge from '@/components/ui/StatusBadge'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { actualizarPabellon, borrarPabellon, cerrarPabellon, reabrirPabellon, type ProveedorFederacionOpcion } from './actions'
import FormularioCancha from './FormularioCancha'
import FormularioCierre from './FormularioCierre'
import FilaCancha from './FilaCancha'
import SelectorDireccionFederacion from './SelectorDireccionFederacion'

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
  sede_partidos: boolean
  proveedor_direccion_id: string | null
  proveedor_direccion_nombre: string | null
  pabellon_externo_id: string | null
  canchas: Cancha[]
}

// `soloLectura` (feature #603): el director técnico ve pabellones y canchas
// sin ninguna acción de edición. `soloBalones` (feature #604): el
// responsable de material, igual, pero edita los balones de cada cancha.
export default function FilaPabellon({
  pabellon,
  proveedores,
  soloLectura = false,
  soloBalones = false,
}: {
  pabellon: Pabellon
  proveedores: ProveedorFederacionOpcion[]
  soloLectura?: boolean
  soloBalones?: boolean
}) {
  const [editando, setEditando] = useState(false)
  const [nombre, setNombre] = useState(pabellon.nombre)
  const [direccion, setDireccion] = useState(pabellon.direccion ?? '')
  const [sedePartidos, setSedePartidos] = useState(pabellon.sede_partidos)
  // Vínculo con el pabellón externo (issue #509) — arranca desde el ya
  // guardado y se limpia en cuanto se toca la dirección a mano, mismo
  // criterio que FormularioPabellon.
  const [proveedorDireccionId, setProveedorDireccionId] = useState<string | null>(pabellon.proveedor_direccion_id)
  const [pabellonExternoId, setPabellonExternoId] = useState<string | null>(pabellon.pabellon_externo_id)
  const [mostrandoSelector, setMostrandoSelector] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  const [mostrandoCierre, setMostrandoCierre] = useState(false)
  const router = useRouter()

  function cambiarDireccion(valor: string) {
    setDireccion(valor)
    setProveedorDireccionId(null)
    setPabellonExternoId(null)
  }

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
    if (sedePartidos && !direccion.trim()) {
      setError('Un pabellón sede de partidos necesita dirección — escríbela o impórtala de un proveedor.')
      return
    }
    setProcesando(true)
    setError(null)

    const resultado = await actualizarPabellon(
      pabellon.id,
      nombre,
      direccion,
      sedePartidos,
      proveedorDireccionId,
      pabellonExternoId
    )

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
    <div className="bg-surface border border-line rounded-lg p-4">
      {editando ? (
        <div className="flex flex-wrap gap-2 items-end mb-2">
          <input
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            className="border border-line rounded-lg px-3 py-1.5 text-sm"
          />
          <input
            value={direccion}
            onChange={(e) => cambiarDireccion(e.target.value)}
            placeholder="Dirección"
            className="border border-line rounded-lg px-3 py-1.5 text-sm"
          />
          {proveedores.length > 0 && (
            <SecondaryButton type="button" onClick={() => setMostrandoSelector(true)} className="h-9 px-3 text-xs">
              Importar de federación
            </SecondaryButton>
          )}
          <label className="flex items-center gap-1.5 text-xs font-body text-ink">
            <input
              type="checkbox"
              checked={sedePartidos}
              onChange={(e) => setSedePartidos(e.target.checked)}
              className="h-4 w-4 rounded border-line text-club focus:ring-club"
            />
            Sede de partidos
          </label>
          <button onClick={guardar} disabled={procesando} className="text-xs bg-club text-white hover:bg-club/90 transition-colors rounded-md px-3 py-2 disabled:opacity-50">
            Guardar
          </button>
          <button
            onClick={() => {
              setEditando(false)
              setError(null)
              setNombre(pabellon.nombre)
              setDireccion(pabellon.direccion ?? '')
              setSedePartidos(pabellon.sede_partidos)
              setProveedorDireccionId(pabellon.proveedor_direccion_id)
              setPabellonExternoId(pabellon.pabellon_externo_id)
            }}
            className="text-xs text-text-secondary px-2"
          >
            Cancelar
          </button>

          {mostrandoSelector && (
            <SelectorDireccionFederacion
              proveedores={proveedores}
              onCerrar={() => setMostrandoSelector(false)}
              onSeleccionado={({ direccion: direccionElegida, proveedorId, externalId }) => {
                setDireccion(direccionElegida)
                setProveedorDireccionId(proveedorId)
                setPabellonExternoId(externalId)
                setMostrandoSelector(false)
              }}
            />
          )}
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
              {pabellon.sede_partidos && <StatusBadge label="Sede de partidos" tono="info" />}
            </div>
            {pabellon.direccion && <p className="text-xs text-text-secondary">{pabellon.direccion}</p>}
            {pabellon.proveedor_direccion_nombre && (
              <p className="text-xs text-text-secondary">Dirección importada de {pabellon.proveedor_direccion_nombre}</p>
            )}
          </div>
          {!soloLectura && (
            <div className="flex gap-2 shrink-0">
              <button onClick={() => setEditando(true)} className="text-xs text-text-secondary hover:underline">
                Editar
              </button>
              {pabellon.disponible ? (
                <button onClick={() => setMostrandoCierre(true)} className="text-xs text-danger hover:underline">
                  Marcar no disponible
                </button>
              ) : (
                <button onClick={reabrir} disabled={procesando} className="text-xs text-club hover:underline disabled:opacity-50">
                  Reabrir
                </button>
              )}
              <button onClick={borrar} disabled={procesando} className="text-xs text-danger hover:underline disabled:opacity-50">
                Borrar
              </button>
            </div>
          )}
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

      {error && <p className="text-xs text-danger mb-2">{error}</p>}

      <div className="flex flex-wrap gap-4 mt-2">
        {pabellon.canchas.map((cancha) => (
          <FilaCancha key={cancha.id} cancha={cancha} soloLectura={soloLectura} soloBalones={soloBalones} />
        ))}
      </div>

      {!soloLectura && (
        <div className="mt-3">
          <FormularioCancha pabellonId={pabellon.id} />
        </div>
      )}
    </div>
  )
}

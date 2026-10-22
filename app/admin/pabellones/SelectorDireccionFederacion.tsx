'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import SecondaryButton from '@/components/ui/SecondaryButton'
import PrimaryButton from '@/components/ui/PrimaryButton'
import EnlaceIrATemporada from '@/components/competiciones/EnlaceIrATemporada'
import { obtenerPabellonesExternos } from './actions'
import { type ProveedorFederacionOpcion } from './pabellonesComun'
import { componerDireccionExterna } from './direccionExterna'
import type { PabellonExternoDTO } from '@/lib/competiciones/proveedores/CompetitionProvider'

type DireccionElegida = { direccion: string; proveedorId: string; externalId: string }

type Props = {
  proveedores: ProveedorFederacionOpcion[]
  onSeleccionado: (datos: DireccionElegida) => void
  onCerrar: () => void
}

const SELECT_CLASE =
  'h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none'

/**
 * Modal "proveedor → pabellón" (issue #509): la búsqueda no cabe inline en
 * el formulario de alta/edición de un pabellón (mismo criterio que
 * FormularioCierre/ModalCompeticion, issue #203) — importa la dirección de
 * uno de los proveedores de competiciones activos (`getPabellonesClub`,
 * FMVBAdapter/RFEVBAdapter) en vez de escribirla a mano. Solo entrega los
 * datos elegidos al llamante (`onSeleccionado`): el guardado real ocurre al
 * enviar el formulario de pabellón, no aquí.
 */
export default function SelectorDireccionFederacion({ proveedores, onSeleccionado, onCerrar }: Props) {
  const [proveedorId, setProveedorId] = useState(proveedores[0]?.id ?? '')
  const [pabellones, setPabellones] = useState<PabellonExternoDTO[] | null>(null)
  const [pabellonElegidoId, setPabellonElegidoId] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enlaceError, setEnlaceError] = useState<string | null>(null)

  async function buscar() {
    if (!proveedorId) return
    setBuscando(true)
    setError(null)
    setEnlaceError(null)
    setPabellones(null)
    setPabellonElegidoId('')

    const resultado = await obtenerPabellonesExternos(proveedorId)
    setBuscando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      setEnlaceError(resultado.enlace ?? null)
      return
    }
    if (resultado.pabellones.length === 0) {
      setError('Ese proveedor no tiene pabellones asociados al club.')
      return
    }
    setPabellones(resultado.pabellones)
  }

  const elegido = pabellones?.find((p) => p.externalId === pabellonElegidoId) ?? null

  function confirmar() {
    if (!elegido) return
    onSeleccionado({ direccion: componerDireccionExterna(elegido), proveedorId, externalId: elegido.externalId })
  }

  return (
    <Modal titulo="Importar dirección de un proveedor" onCerrar={onCerrar} conCerrar>
      <div className="flex flex-col gap-3">
        <FormField label="Proveedor" htmlFor="selector-direccion-proveedor">
          <div className="flex gap-2">
            <select
              id="selector-direccion-proveedor"
              value={proveedorId}
              onChange={(e) => {
                setProveedorId(e.target.value)
                setPabellones(null)
                setPabellonElegidoId('')
                setError(null)
                setEnlaceError(null)
              }}
              className={SELECT_CLASE}
            >
              {proveedores.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
            <SecondaryButton type="button" onClick={buscar} disabled={buscando || !proveedorId} className="shrink-0">
              {buscando ? 'Buscando…' : 'Buscar'}
            </SecondaryButton>
          </div>
        </FormField>

        {pabellones && (
          <FormField label="Pabellón" htmlFor="selector-direccion-pabellon">
            <select
              id="selector-direccion-pabellon"
              value={pabellonElegidoId}
              onChange={(e) => setPabellonElegidoId(e.target.value)}
              className={SELECT_CLASE}
            >
              <option value="">Selecciona…</option>
              {pabellones.map((p) => (
                <option key={p.externalId} value={p.externalId}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </FormField>
        )}

        {elegido && <p className="font-body text-sm text-text-secondary">{componerDireccionExterna(elegido)}</p>}

        {error && (
          <p className="font-body text-sm text-danger">
            {error}
            {enlaceError && (
              <>
                {' '}
                <EnlaceIrATemporada href={enlaceError} />
              </>
            )}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <SecondaryButton type="button" onClick={onCerrar}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="button" tono="accion" onClick={confirmar} disabled={!elegido}>
            Usar esta dirección
          </PrimaryButton>
        </div>
      </div>
    </Modal>
  )
}

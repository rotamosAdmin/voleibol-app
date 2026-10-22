'use client'

import { useState } from 'react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { CATALOGO_ALERTAS, type ConfiguracionAlerta } from '@/lib/operaciones/configuracionAlertas'
import { guardarConfiguracionAlertas } from './actions'

type ModalConfigurarAlertasProps = {
  configuracionInicial: ConfiguracionAlerta[]
  /** Recibe lo guardado: quien monta el modal lo conserva sin depender de que las props nuevas lleguen a este estado. */
  onGuardado: (configuracion: ConfiguracionAlerta[]) => void
  onCancelar: () => void
}

/**
 * Contenido del modal "Configurar alertas" (feature #570): una casilla por
 * alerta automática del catálogo. Los cambios solo se envían al pulsar
 * Guardar — cancelar o cerrar el Modal (lo monta OperacionesExplorer, que
 * lo desmonta al cerrar) descarta lo marcado. Desactivar solo frena la
 * generación de alertas nuevas; las existentes siguen en la bandeja.
 */
export default function ModalConfigurarAlertas({ configuracionInicial, onGuardado, onCancelar }: ModalConfigurarAlertasProps) {
  const [activas, setActivas] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(CATALOGO_ALERTAS.map((a) => [a.codigo, configuracionInicial.find((c) => c.codigo === a.codigo)?.activa ?? true]))
  )
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  async function guardar() {
    setError(null)
    setGuardando(true)
    const configuracion = CATALOGO_ALERTAS.map((a) => ({ codigo: a.codigo, activa: activas[a.codigo] }))
    const resultado = await guardarConfiguracionAlertas(configuracion)
    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onGuardado(configuracion)
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm font-body text-text-secondary">
        Una alerta desactivada deja de generarse. Las que ya estén en la bandeja se mantienen.
      </p>

      <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
        {CATALOGO_ALERTAS.map((a) => (
          <li key={a.codigo}>
            <label className="flex cursor-pointer items-start gap-3 px-4 py-3">
              <input
                type="checkbox"
                checked={activas[a.codigo]}
                onChange={(e) => setActivas((actual) => ({ ...actual, [a.codigo]: e.target.checked }))}
                disabled={guardando}
                className="mt-0.5 h-4 w-4 shrink-0 accent-club"
              />
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-medium font-body text-ink">{a.nombre}</span>
                <span className="text-xs font-body text-text-secondary">{a.descripcion}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>

      {error && <p className="text-sm font-body text-danger">{error}</p>}

      <div className="flex justify-end gap-2">
        <SecondaryButton type="button" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </SecondaryButton>
        <PrimaryButton type="button" onClick={guardar} disabled={guardando}>
          Guardar
        </PrimaryButton>
      </div>
    </div>
  )
}

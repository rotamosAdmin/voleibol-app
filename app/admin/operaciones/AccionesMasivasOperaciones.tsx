import { Bell, CheckCheck, Trash2 } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'

type PropsBarra = {
  seleccionadas: number
  procesando: boolean
  error: string | null
  puedeAdministrar: boolean
  onQuitarSeleccion: () => void
  onResolver: () => void
  onEliminar: () => void
}

/** Issue #567: barra de acciones sobre las operaciones seleccionadas. */
export function BarraAccionesMasivas({ seleccionadas, procesando, error, puedeAdministrar, onQuitarSeleccion, onResolver, onEliminar }: PropsBarra) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface px-4 py-3 md:flex-row md:items-center">
      <p className="text-sm font-medium font-body text-ink">
        {seleccionadas} {seleccionadas === 1 ? 'seleccionada' : 'seleccionadas'}
      </p>
      <div className="flex flex-wrap items-center gap-2 md:ml-auto">
        <button
          type="button"
          onClick={onQuitarSeleccion}
          disabled={procesando}
          className="px-2 text-sm font-medium font-body text-text-secondary hover:text-ink disabled:opacity-50"
        >
          Quitar selección
        </button>
        <SecondaryButton type="button" onClick={onResolver} disabled={procesando} className="flex items-center gap-2">
          <CheckCheck size={16} className="text-club" aria-hidden="true" />
          Marcar resueltas
        </SecondaryButton>
        {puedeAdministrar && (
          <SecondaryButton type="button" onClick={onEliminar} disabled={procesando} className="flex items-center gap-2">
            <Trash2 size={16} className="text-danger" aria-hidden="true" />
            <span className="text-danger">Eliminar</span>
          </SecondaryButton>
        )}
      </div>
      {error && <p className="text-sm font-body text-danger md:basis-full">{error}</p>}
    </div>
  )
}

type PropsEliminar = {
  cantidad: number
  incluyeAlertas: boolean
  procesando: boolean
  onConfirmar: () => void
  onCerrar: () => void
}

export function ModalEliminarOperaciones({ cantidad, incluyeAlertas, procesando, onConfirmar, onCerrar }: PropsEliminar) {
  return (
    <Modal titulo="Eliminar operaciones" onCerrar={() => !procesando && onCerrar()} conCerrar>
      <div className="flex flex-col gap-4">
        <p className="text-sm font-body text-ink">
          ¿Eliminar {cantidad === 1 ? '1 operación' : `${cantidad} operaciones`}? Esta acción no se puede deshacer.
        </p>
        {incluyeAlertas && (
          <p className="flex items-start gap-1.5 rounded-md bg-competicion/20 px-2 py-1.5 text-xs font-body text-ink">
            <Bell size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            Las alertas de entrenamiento insuficiente de esta semana se vuelven a generar al recargar la bandeja si la condición se sigue cumpliendo. Para quitarlas de la bandeja, márcalas resueltas.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={procesando}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="button" tono="peligro" onClick={onConfirmar} disabled={procesando}>
            Eliminar
          </PrimaryButton>
        </div>
      </div>
    </Modal>
  )
}

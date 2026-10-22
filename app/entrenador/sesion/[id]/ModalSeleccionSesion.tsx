import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'

type Props = {
  titulo: string
  pregunta: string
  /** Primera opción, sin valor: «Selecciona…», «Motivo…». */
  placeholder: string
  opciones: readonly { valor: string; etiqueta: string }[]
  valor: string
  onCambiar: (valor: string) => void
  error: string | null
  confirmando: boolean
  /** El botón de confirmar es el rojo de las acciones destructivas (cancelar el entrenamiento). */
  peligro?: boolean
  onConfirmar: () => void
  onCerrar: () => void
}

/** Modal «pregunta + desplegable + Volver/OK» de reasignar, cancelar y deshacer la cancelación. */
export default function ModalSeleccionSesion({ titulo, pregunta, placeholder, opciones, valor, onCambiar, error, confirmando, peligro = false, onConfirmar, onCerrar }: Props) {
  return (
    <Modal titulo={titulo} onCerrar={onCerrar} conCerrar>
      <div className="flex flex-col gap-3">
        <p className="font-body text-sm text-text-secondary">{pregunta}</p>
        <select
          value={valor}
          onChange={(e) => onCambiar(e.target.value)}
          className="h-10 w-full rounded-lg border border-line bg-surface px-3 font-body text-sm text-ink"
        >
          <option value="">{placeholder}</option>
          {opciones.map((o) => (
            <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
          ))}
        </select>
        {error && <p className="font-body text-sm text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar}>Volver</SecondaryButton>
          {peligro ? (
            <button
              type="button"
              onClick={onConfirmar}
              disabled={!valor || confirmando}
              className="h-11 rounded-lg bg-danger px-4 font-body font-medium text-white transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {confirmando ? '…' : 'OK'}
            </button>
          ) : (
            <PrimaryButton type="button" onClick={onConfirmar} disabled={!valor || confirmando}>
              {confirmando ? '…' : 'OK'}
            </PrimaryButton>
          )}
        </div>
      </div>
    </Modal>
  )
}

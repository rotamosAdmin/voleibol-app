import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { darDeBajaDeportista } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/deportistasActions'

type Props = {
  nombre: string
  equipoNombre: string
  equipoDeportistaId: string
  onCerrar: () => void
  onQuitado: () => void
}

/** Cierra hoy el alta del deportista en su equipo: queda en el historial y se queda sin equipo esta temporada. */
export default function ModalQuitarEquipo({ nombre, equipoNombre, equipoDeportistaId, onCerrar, onQuitado }: Props) {
  const [quitando, setQuitando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function quitarEquipo() {
    setQuitando(true)
    setError(null)
    const resultado = await darDeBajaDeportista(equipoDeportistaId)
    setQuitando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onQuitado()
  }

  return (
    <Modal titulo={`Quitar equipo — ${nombre}`} onCerrar={() => !quitando && onCerrar()} conCerrar>
      <div className="flex flex-col gap-4">
        <p className="font-body text-sm text-ink">
          El alta en {equipoNombre} se cerrará hoy y quedará en el historial. El deportista se quedará sin equipo en esta
          temporada.
        </p>
        {error && <p className="text-sm font-body text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={quitando}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="button" tono="peligro" onClick={quitarEquipo} disabled={quitando}>
            {quitando ? 'Quitando…' : 'Quitar equipo'}
          </PrimaryButton>
        </div>
      </div>
    </Modal>
  )
}

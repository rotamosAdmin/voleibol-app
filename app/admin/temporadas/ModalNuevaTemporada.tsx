'use client'

import Modal from '@/components/ui/Modal'
import FormularioTemporada from './FormularioTemporada'

/** Alta de temporada (feature #749): desde el menú `⋮` y el estado vacío de Temporadas. Nace inactiva. */
export default function ModalNuevaTemporada({ onCerrar }: { onCerrar: () => void }) {

  return (
    <Modal titulo="Nueva temporada" onCerrar={onCerrar} ancho="md" conCerrar>
      <FormularioTemporada
        onGuardado={() => {
          onCerrar()
        }}
      />
    </Modal>
  )
}

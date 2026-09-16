'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Pencil } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import FormularioTemporada from '../FormularioTemporada'

type TemporadaEditable = { id: string; nombre: string; fecha_inicio: string; fecha_fin: string }

/**
 * Edición de una temporada existente desde su propia ficha — issue #263,
 * mismo criterio que Entrenadores/Deportistas (`PersonHeader#onEditar` +
 * `ModalEditarDatosPersonales`): la lista ya no abre un modal de edición
 * sobre sí misma, el lápiz de la fila lleva aquí igual que la fila.
 */
export default function EditarTemporada({ temporada }: { temporada: TemporadaEditable }) {
  const router = useRouter()
  const [editando, setEditando] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setEditando(true)}
        className="flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 font-body text-sm text-info hover:bg-marfil"
      >
        <Pencil size={16} aria-hidden="true" />
        Editar
      </button>

      {editando && (
        <Modal titulo="Editar temporada" onCerrar={() => setEditando(false)}>
          <FormularioTemporada
            temporada={temporada}
            onGuardado={() => {
              setEditando(false)
              router.refresh()
            }}
          />
        </Modal>
      )}
    </>
  )
}

'use client'

import { useState } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import MenuAcciones, { OpcionMenu } from '@/components/ui/MenuAcciones'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'

type MenuPatrocinadorProps = {
  nombre: string
  esPrimero: boolean
  esUltimo: boolean
  ocupado: boolean
  onMover: (direccion: 'subir' | 'bajar') => void
  /** Devuelve el error, o `null` si se ha eliminado. */
  onEliminar: () => Promise<string | null>
}

/**
 * Menú `⋮` de cada patrocinador en Ajustes › Patrocinadores (feature #812,
 * mismo patrón que `MenuTemporada`, con `MenuAcciones`): «Subir» y «Bajar»
 * cambian su posición en el orden (el de la modal y los carruseles) y
 * «Eliminar» pide confirmación en un `Modal`.
 */
export default function MenuPatrocinador({ nombre, esPrimero, esUltimo, ocupado, onMover, onEliminar }: MenuPatrocinadorProps) {
  const [confirmando, setConfirmando] = useState(false)
  const [eliminando, setEliminando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function eliminar() {
    setEliminando(true)
    setError(null)
    const fallo = await onEliminar()
    setEliminando(false)
    if (fallo) setError(fallo)
    else setConfirmando(false)
  }

  return (
    <>
      <MenuAcciones etiqueta={`Más opciones de ${nombre}`} compacto ancho="w-44" deshabilitado={ocupado}>
        {(cerrar) => (
          <>
            {!esPrimero && (
              <OpcionMenu
                icono={<ArrowUp size={16} />}
                onClick={() => {
                  cerrar()
                  onMover('subir')
                }}
              >
                Subir
              </OpcionMenu>
            )}
            {!esUltimo && (
              <OpcionMenu
                icono={<ArrowDown size={16} />}
                onClick={() => {
                  cerrar()
                  onMover('bajar')
                }}
              >
                Bajar
              </OpcionMenu>
            )}
            <OpcionMenu
              peligro
              icono={<Trash2 size={16} />}
              onClick={() => {
                cerrar()
                setError(null)
                setConfirmando(true)
              }}
            >
              Eliminar
            </OpcionMenu>
          </>
        )}
      </MenuAcciones>

      {confirmando && (
        <Modal titulo="Eliminar patrocinador" onCerrar={() => !eliminando && setConfirmando(false)} conCerrar>
          <div className="flex flex-col gap-4">
            <p className="text-sm font-body text-text-secondary">
              ¿Eliminar a <strong className="text-ink">{nombre}</strong>? Dejará de mostrarse en la aplicación y se borrará su
              logotipo. Esta acción no se puede deshacer; si solo quieres ocultarlo, desactívalo.
            </p>
            {error && (
              <p role="alert" className="text-sm font-body text-danger">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <SecondaryButton type="button" onClick={() => setConfirmando(false)} disabled={eliminando}>
                Cancelar
              </SecondaryButton>
              <PrimaryButton type="button" tono="peligro" onClick={eliminar} disabled={eliminando}>
                {eliminando ? 'Eliminando…' : 'Eliminar'}
              </PrimaryButton>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}

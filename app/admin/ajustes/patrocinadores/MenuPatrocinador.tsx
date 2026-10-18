'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, MoreVertical, Trash2 } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'

function OpcionMenu({
  icono,
  children,
  onClick,
  peligro = false,
}: {
  icono: ReactNode
  children: ReactNode
  onClick: () => void
  peligro?: boolean
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-2 px-3 py-2 text-left font-body text-sm hover:bg-marfil ${peligro ? 'text-danger' : 'text-ink'}`}
    >
      <span className={peligro ? 'text-danger' : 'text-text-secondary'} aria-hidden="true">
        {icono}
      </span>
      {children}
    </button>
  )
}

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
 * mismo patrón que `MenuTemporada`): «Subir» y «Bajar» cambian su posición
 * en el orden (el de la modal y los carruseles) y «Eliminar» pide
 * confirmación en un `Modal`.
 */
export default function MenuPatrocinador({ nombre, esPrimero, esUltimo, ocupado, onMover, onEliminar }: MenuPatrocinadorProps) {
  const [abierto, setAbierto] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [eliminando, setEliminando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const contenedor = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!abierto) return
    function alPulsarFuera(evento: MouseEvent) {
      if (!contenedor.current?.contains(evento.target as Node)) setAbierto(false)
    }
    function alPulsarTecla(evento: KeyboardEvent) {
      if (evento.key === 'Escape') setAbierto(false)
    }
    document.addEventListener('mousedown', alPulsarFuera)
    document.addEventListener('keydown', alPulsarTecla)
    return () => {
      document.removeEventListener('mousedown', alPulsarFuera)
      document.removeEventListener('keydown', alPulsarTecla)
    }
  }, [abierto])

  async function eliminar() {
    setEliminando(true)
    setError(null)
    const fallo = await onEliminar()
    setEliminando(false)
    if (fallo) setError(fallo)
    else setConfirmando(false)
  }

  return (
    <div ref={contenedor} className="relative">
      <button
        type="button"
        aria-label={`Más opciones de ${nombre}`}
        aria-haspopup="menu"
        aria-expanded={abierto}
        disabled={ocupado}
        onClick={() => setAbierto((a) => !a)}
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-text-secondary hover:bg-marfil disabled:opacity-50"
      >
        <MoreVertical size={16} aria-hidden="true" />
      </button>

      {abierto && (
        <div
          role="menu"
          className="absolute right-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-lg"
        >
          {!esPrimero && (
            <OpcionMenu
              icono={<ArrowUp size={16} />}
              onClick={() => {
                setAbierto(false)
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
                setAbierto(false)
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
              setAbierto(false)
              setError(null)
              setConfirmando(true)
            }}
          >
            Eliminar
          </OpcionMenu>
        </div>
      )}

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
    </div>
  )
}

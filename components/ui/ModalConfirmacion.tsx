'use client'

import { ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import Modal from './Modal'
import PrimaryButton from './PrimaryButton'
import SecondaryButton from './SecondaryButton'

export type OpcionesConfirmacion = {
  titulo?: string
  mensaje: ReactNode
  /** Rótulo del botón que confirma (por defecto «Confirmar»). */
  accion?: string
  /** `peligro` (por defecto) para borrar, dar de baja o desactivar; `club` para el resto. */
  tono?: 'club' | 'peligro'
}

/** Resultado de `onConfirmar`: un texto es el error que se muestra en el propio modal, que sigue abierto. */
export type ResultadoConfirmacion = void | { error: string }

type ModalConfirmacionProps = OpcionesConfirmacion & {
  onConfirmar: () => ResultadoConfirmacion | Promise<ResultadoConfirmacion>
  onCerrar: () => void
}

/**
 * Confirmación en un `Modal` en vez del `confirm()` del navegador (techdebt
 * #904). Para una acción con su propio flujo (esperar a la Server Action y
 * mostrar su error) se usa el componente; para un «¿seguro?» dentro de una
 * función se usa `useConfirmacion`.
 */
export default function ModalConfirmacion({
  titulo = 'Confirmar',
  mensaje,
  accion = 'Confirmar',
  tono = 'peligro',
  onConfirmar,
  onCerrar,
}: ModalConfirmacionProps) {
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirmar() {
    if (procesando) return
    setProcesando(true)
    setError(null)
    try {
      const resultado = await onConfirmar()
      if (resultado && 'error' in resultado) setError(resultado.error)
    } catch {
      setError('No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.')
    } finally {
      setProcesando(false)
    }
  }

  return (
    <Modal titulo={titulo} onCerrar={() => !procesando && onCerrar()} conCerrar>
      <div className="flex flex-col gap-4">
        <div className="whitespace-pre-line font-body text-sm text-ink">{mensaje}</div>
        {error && (
          <p role="alert" className="font-body text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={procesando}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="button" tono={tono} onClick={confirmar} disabled={procesando}>
            {procesando ? `${accion.replace(/r$/, 'ndo')}…` : accion}
          </PrimaryButton>
        </div>
      </div>
    </Modal>
  )
}

/**
 * Sustituto directo de `confirm()`: `if (!(await confirmar({ mensaje }))) return`.
 * Quien lo usa pinta `modal` (null mientras no hay nada que preguntar). Cerrar
 * el modal, con «Cancelar», Escape o la `X`, resuelve `false`.
 */
export function useConfirmacion() {
  const [pendiente, setPendiente] = useState<OpcionesConfirmacion | null>(null)
  const resolver = useRef<((acepta: boolean) => void) | null>(null)

  const terminar = useCallback((acepta: boolean) => {
    resolver.current?.(acepta)
    resolver.current = null
    setPendiente(null)
  }, [])

  const confirmar = useCallback((opciones: OpcionesConfirmacion) => {
    resolver.current?.(false)
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve
      setPendiente(opciones)
    })
  }, [])

  // Si quien lo usa se desmonta con la pregunta abierta, no deja la promesa colgada.
  useEffect(
    () => () => {
      resolver.current?.(false)
      resolver.current = null
    },
    [],
  )

  const modal = pendiente ? (
    <ModalConfirmacion {...pendiente} onConfirmar={() => terminar(true)} onCerrar={() => terminar(false)} />
  ) : null

  return { confirmar, modal }
}

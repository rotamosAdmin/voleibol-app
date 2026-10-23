'use client'

import { useState, type ComponentProps, type FormEvent, type ReactNode } from 'react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'

const ERROR_DE_CONEXION = 'No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.'

type RespuestaEnvio = { ok: true } | { ok: false; error: string }

/**
 * Estado de envío de un formulario en un modal (techdebt #908): `guardando`,
 * el `error` general y el envío con su `try/catch/finally` — éxito, fallo de
 * la acción (con la oportunidad de recoger errores por campo) y fallo de
 * red. Un envío en curso se ignora.
 */
export function useEnvioModal() {
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function enviar<R extends RespuestaEnvio>(
    envio: () => Promise<R>,
    { alExito, alFallo }: { alExito: (respuesta: Extract<R, { ok: true }>) => void; alFallo?: (respuesta: Extract<R, { ok: false }>) => void }
  ) {
    setGuardando(true)
    try {
      const respuesta = await envio()
      if (respuesta.ok) {
        alExito(respuesta as Extract<R, { ok: true }>)
        return
      }
      setError(respuesta.error)
      alFallo?.(respuesta as Extract<R, { ok: false }>)
    } catch {
      setError(ERROR_DE_CONEXION)
    } finally {
      setGuardando(false)
    }
  }

  return { guardando, error, setError, enviar }
}

type ModalFormularioGuardadoProps = {
  titulo: string
  ancho: ComponentProps<typeof Modal>['ancho']
  guardando: boolean
  error: string | null
  onSubmit: (evento: FormEvent) => void
  onCerrar: () => void
  /** Deshabilita «Guardar» además de mientras se guarda (sin opciones que elegir, imagen en proceso…). */
  guardarDeshabilitado?: boolean
  /** Separación vertical entre los bloques del formulario. */
  espaciado?: 'gap-4' | 'gap-6'
  children: ReactNode
}

/**
 * Modal con un formulario que se guarda: título, campos, error general y los
 * botones «Cancelar» / «Guardar». Lo usan los modales de ligas (edición,
 * pabellón, equipo) y el de patrocinadores (techdebt #908).
 */
export default function ModalFormularioGuardado({
  titulo, ancho, guardando, error, onSubmit, onCerrar, guardarDeshabilitado = false, espaciado = 'gap-4', children,
}: ModalFormularioGuardadoProps) {
  return (
    <Modal titulo={titulo} onCerrar={() => !guardando && onCerrar()} ancho={ancho} conCerrar>
      <form onSubmit={onSubmit} noValidate className={`flex flex-col ${espaciado}`}>
        {children}

        {error && (
          <p role="alert" className="text-sm font-body text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="submit" disabled={guardando || guardarDeshabilitado}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </PrimaryButton>
        </div>
      </form>
    </Modal>
  )
}

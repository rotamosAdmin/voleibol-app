'use client'

import { useState, type ReactNode } from 'react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'

export type ObjetivoCuadrante =
  | { modo: 'sesion'; sesionId: string }
  | { modo: 'ocurrencia'; horarioId: string; fecha: string }

export type ContextoEmailCuadrante = {
  equipoNombre: string
  pabellonNombre: string | null
  canchaNombre: string | null
  fechaHora: string
  duracionMinutos: number | null
}

type AccionCuadranteConMotivoProps = {
  objetivo: ObjetivoCuadrante
  contexto: ContextoEmailCuadrante
  className?: string
  /** Etiqueta accesible y tooltip del icono: «Cancelar», «Deshacer». */
  etiqueta: string
  icono: ReactNode
  claseIcono: string
  titulo: string
  motivos: readonly { valor: string; etiqueta: string }[]
  /** Cancelar es destructivo (botón rojo); deshacer, no (botón primario). */
  confirmarPeligro?: boolean
  ejecutar: (objetivo: ObjetivoCuadrante, motivo: string, contexto: ContextoEmailCuadrante) => Promise<{ ok: true } | { ok: false; error: string }>
}

/**
 * Icono que abre un modal con un motivo obligatorio y ejecuta la acción de
 * cuadrante sobre una sesión o una ocurrencia. Lo usan «Cancelar»
 * (`BotonCancelarCuadrante`) y «Deshacer» (`BotonDeshacerCuadrante`) —
 * techdebt #908.
 */
export default function AccionCuadranteConMotivo({
  objetivo, contexto, className, etiqueta, icono, claseIcono, titulo, motivos, confirmarPeligro = false, ejecutar,
}: AccionCuadranteConMotivoProps) {
  const [mostrarModal, setMostrarModal] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function cerrar() {
    setMostrarModal(false)
    setMotivo('')
    setError(null)
  }

  async function confirmar() {
    if (!motivo) return
    setProcesando(true)
    setError(null)

    const resultado = await ejecutar(objetivo, motivo, contexto)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setMostrarModal(false)
  }

  return (
    <>
      <button
        type="button"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setMostrarModal(true) }}
        aria-label={etiqueta}
        title={etiqueta}
        className={className ?? claseIcono}
      >
        {icono}
      </button>

      {mostrarModal && (
        <Modal titulo={titulo} onCerrar={cerrar} conCerrar>
          <div className="flex flex-col gap-3">
            <p className="text-sm font-body text-text-secondary">
              {contexto.equipoNombre}
              {contexto.pabellonNombre && ` · ${contexto.pabellonNombre}`}
              {contexto.canchaNombre && ` · ${contexto.canchaNombre}`}
            </p>
            <select
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink"
            >
              <option value="">Motivo…</option>
              {motivos.map((m) => (
                <option key={m.valor} value={m.valor}>{m.etiqueta}</option>
              ))}
            </select>
            {error && <p className="text-sm font-body text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <SecondaryButton type="button" onClick={cerrar}>
                Volver
              </SecondaryButton>
              {confirmarPeligro ? (
                <button
                  type="button"
                  onClick={confirmar}
                  disabled={!motivo || procesando}
                  className="h-11 rounded-lg bg-danger px-4 font-medium font-body text-white transition-colors hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {procesando ? '…' : 'OK'}
                </button>
              ) : (
                <PrimaryButton type="button" onClick={confirmar} disabled={!motivo || procesando}>
                  {procesando ? '…' : 'OK'}
                </PrimaryButton>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}

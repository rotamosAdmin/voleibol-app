'use client'

import { useCallback, useState } from 'react'
import { useConfirmacion } from '@/components/ui/ModalConfirmacion'
import { borrarPabellon, cerrarPabellon, reabrirPabellon } from './actions'
import FormularioCierre from './FormularioCierre'
import type { PabellonPantalla } from './modelo'

/**
 * Cerrar («Inactivo»), reabrir y borrar un pabellón, compartidos por el panel
 * de edición y el menú ⋮ de cada fila del listado (feature #843): mismas
 * Server Actions y mismas confirmaciones que tenía `FilaPabellon`.
 * `modales` (cierre y confirmación de borrado) hay que pintarlo donde se use el hook.
 */
export function useAccionesPabellon(pabellon: Pick<PabellonPantalla, 'id' | 'nombre'>, onBorrado?: () => void) {
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  const [mostrandoCierre, setMostrandoCierre] = useState(false)
  const { confirmar, modal: modalConfirmacion } = useConfirmacion()
  const limpiarError = useCallback(() => setError(null), [])

  async function reabrir() {
    setProcesando(true)
    setError(null)
    const resultado = await reabrirPabellon(pabellon.id)
    setProcesando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
  }

  async function borrar() {
    const seguro = await confirmar({
      mensaje: `¿Borrar el pabellón "${pabellon.nombre}" y sus canchas? Esta acción no se puede deshacer.`,
      accion: 'Borrar',
    })
    if (!seguro) return
    setProcesando(true)
    setError(null)
    const resultado = await borrarPabellon(pabellon.id, pabellon.nombre)
    setProcesando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onBorrado?.()
  }

  const modalCierre = mostrandoCierre ? (
    <FormularioCierre
      titulo={`Cerrar ${pabellon.nombre}`}
      alConfirmar={(motivo, fechaFin) => cerrarPabellon(pabellon.id, motivo, fechaFin)}
      onExito={() => {
        setMostrandoCierre(false)
      }}
      onCerrar={() => setMostrandoCierre(false)}
    />
  ) : null

  return {
    error,
    limpiarError,
    procesando,
    reabrir,
    borrar,
    pedirCierre: () => setMostrandoCierre(true),
    modales: (
      <>
        {modalCierre}
        {modalConfirmacion}
      </>
    ),
  }
}

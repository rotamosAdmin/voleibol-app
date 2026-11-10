'use client'

import Modal from '@/components/ui/Modal'
import ListaResultadosEquipo, { type FilaResultado } from './ListaResultadosEquipo'

/** Resultados que muestra el modal de la web pública. */
export const RESULTADOS_WEB_PUBLICA = 5

/**
 * Feature #1066: lo único que la web pública muestra de un equipo al pulsar su
 * nombre en el detalle de un partido — sus últimos resultados. La información
 * completa (evolución, clasificación recalculada, próximos partidos) es solo
 * de la app.
 */
export default function UltimosResultadosEquipoModal({
  equipo,
  resultados,
  proveedorCode,
  onCerrar,
}: {
  equipo: string
  resultados: FilaResultado[]
  proveedorCode: string | null
  onCerrar: () => void
}) {
  return (
    <Modal titulo={`Últimos resultados de ${equipo}`} onCerrar={onCerrar} conCerrar ancho="md">
      <ListaResultadosEquipo resultados={resultados} proveedorCode={proveedorCode} />
    </Modal>
  )
}

'use client'

import { useAperturaEquipo } from '@/components/partidos/ProveedorAnalisisRival'
import InformacionEquipoModal from './InformacionEquipoModal'
import UltimosResultadosEquipoModal from './UltimosResultadosEquipoModal'

/**
 * Feature #1066: ¿se puede pulsar el nombre de nuestro equipo? Sí si hay id y
 * el `ProveedorAnalisisRival` de la pantalla sabe qué abrir: la información
 * del equipo (app) o sus últimos resultados (web pública).
 */
export function useEquipoPulsable(equipoId: string | null | undefined): boolean {
  const apertura = useAperturaEquipo()
  return !!equipoId && !!((apertura?.cargar && apertura.ruta) || apertura?.ultimosResultados)
}

type ModalEquipoProps = {
  equipoId: string
  nombre: string
  clubIdExterno: string | null
  proveedorCode: string | null
  onCerrar: () => void
}

/**
 * Modal que abre el nombre de nuestro equipo (lista y detalle de un partido):
 * en la app, `InformacionEquipoModal` con un enlace a la información completa;
 * en la web pública, `UltimosResultadosEquipoModal`. Un solo sitio decide
 * cuál, para que fila y detalle se comporten igual.
 */
export default function ModalEquipo({ equipoId, nombre, clubIdExterno, proveedorCode, onCerrar }: ModalEquipoProps) {
  const apertura = useAperturaEquipo()
  if (apertura?.cargar && apertura.ruta) {
    return (
      <InformacionEquipoModal
        equipoId={equipoId}
        nombre={nombre}
        clubIdExterno={clubIdExterno}
        proveedorCode={proveedorCode}
        href={`${apertura.ruta}/${equipoId}`}
        cargar={apertura.cargar}
        onCerrar={onCerrar}
      />
    )
  }
  if (apertura?.ultimosResultados) {
    return <UltimosResultadosEquipoModal equipo={nombre} resultados={apertura.ultimosResultados(equipoId)} proveedorCode={proveedorCode} onCerrar={onCerrar} />
  }
  return null
}

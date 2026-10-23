'use client'

import { Trash2 } from 'lucide-react'
import { MOTIVOS_CANCELACION } from '@/lib/motivosCancelacion'
import AccionCuadranteConMotivo, { type ContextoEmailCuadrante, type ObjetivoCuadrante } from './AccionCuadranteConMotivo'
import { cancelarCuadrante } from './actions'

export default function BotonCancelarCuadrante({
  objetivo, contexto, className,
}: { objetivo: ObjetivoCuadrante; contexto: ContextoEmailCuadrante; className?: string }) {
  return (
    <AccionCuadranteConMotivo
      objetivo={objetivo}
      contexto={contexto}
      className={className}
      etiqueta="Cancelar"
      icono={<Trash2 size={16} aria-hidden="true" />}
      claseIcono="shrink-0 text-danger hover:opacity-80"
      titulo="Cancelar entrenamiento"
      motivos={MOTIVOS_CANCELACION}
      confirmarPeligro
      ejecutar={cancelarCuadrante}
    />
  )
}

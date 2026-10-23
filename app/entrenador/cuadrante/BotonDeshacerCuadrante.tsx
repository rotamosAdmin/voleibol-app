'use client'

import { Undo2 } from 'lucide-react'
import { MOTIVOS_DESHACER_CANCELACION } from '@/lib/motivosDeshacerCancelacion'
import AccionCuadranteConMotivo, { type ContextoEmailCuadrante, type ObjetivoCuadrante } from './AccionCuadranteConMotivo'
import { deshacerCancelacionCuadrante } from './actions'

export default function BotonDeshacerCuadrante({
  objetivo, contexto, className,
}: { objetivo: ObjetivoCuadrante; contexto: ContextoEmailCuadrante; className?: string }) {
  return (
    <AccionCuadranteConMotivo
      objetivo={objetivo}
      contexto={contexto}
      className={className}
      etiqueta="Deshacer"
      icono={<Undo2 size={16} aria-hidden="true" />}
      claseIcono="shrink-0 text-club hover:opacity-80"
      titulo="Deshacer cancelación"
      motivos={MOTIVOS_DESHACER_CANCELACION}
      ejecutar={deshacerCancelacionCuadrante}
    />
  )
}

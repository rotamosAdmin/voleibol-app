'use client'

import ModalConfirmacion from '@/components/ui/ModalConfirmacion'
import type { ResultadoEdicionLiga } from './ligasComun'

/**
 * Confirmación de quitar un participante o un pabellón de una edición de liga
 * (feature #829). Quitar solo lo saca de la liga: el equipo o el pabellón del
 * club no se tocan. Si el servidor lo rechaza (p. ej. un participante con
 * partidos), el motivo se muestra aquí.
 */
export default function ModalQuitarLiga({
  titulo,
  pregunta,
  quitar,
  onQuitado,
  onCerrar,
  accion = 'Quitar',
  mensajeHecho = 'Quitado de la liga.',
}: {
  titulo: string
  pregunta: string
  quitar: () => Promise<ResultadoEdicionLiga>
  onQuitado: (mensaje: string) => void
  onCerrar: () => void
  /** Verbo del botón (feature #851: «Borrar» para clubs, partidos y ligas). */
  accion?: string
  mensajeHecho?: string
}) {
  return (
    <ModalConfirmacion
      titulo={titulo}
      mensaje={pregunta}
      accion={accion}
      onCerrar={onCerrar}
      onConfirmar={async () => {
        const resultado = await quitar()
        if (resultado.ok) {
          onQuitado(mensajeHecho)
          return
        }
        return { error: resultado.error }
      }}
    />
  )
}

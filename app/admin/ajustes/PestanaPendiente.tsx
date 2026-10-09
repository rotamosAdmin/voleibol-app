import EmptyState from '@/components/ui/EmptyState'
import { PESTANAS_AJUSTES, type IdPestanaAjustes } from './pestanas'

/**
 * Contenido provisional de una pestaña de Ajustes (feature #670): la
 * estructura y la navegación llegan antes que los formularios, que
 * implementan las demás sub-issues de la épica #669.
 */
export default function PestanaPendiente({ id }: { id: IdPestanaAjustes }) {
  const { titulo, Icono } = PESTANAS_AJUSTES.find((p) => p.id === id)!
  return (
    <EmptyState
      icono={<Icono size={48} strokeWidth={1.75} className="text-club" />}
      titulo={titulo}
      descripcion="Esta sección todavía no está disponible."
    />
  )
}

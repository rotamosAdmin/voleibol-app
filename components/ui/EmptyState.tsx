import { ReactNode } from 'react'
import PrimaryButton from './PrimaryButton'
import SecondaryButton from './SecondaryButton'

type EmptyStateBoton = {
  label: string
  icono?: ReactNode
  onClick?: () => void
}

type EmptyStateProps = {
  /** Ya dimensionado y coloreado por quien llama, p. ej. `<Users size={48} className="text-club" />` — mismo criterio que `PersonHeader`/`IncidentForm`. */
  icono: ReactNode
  titulo: string
  descripcion?: string
  primario?: EmptyStateBoton
  secundario?: EmptyStateBoton
  /** Fila horizontal compacta para espacios estrechos (p. ej. dentro de otra tarjeta) — por defecto, bloque centrado vertical. */
  compacta?: boolean
  /** Sin borde ni fondo propios, para ir dentro de otra caja (celda vacía de `DataTable`, modal, tarjeta): la caja la pone quien contiene. */
  sinMarco?: boolean
}

/**
 * Estado vacío reutilizable — componente contractual, ver docs/DESIGN.md
 * §10 "EmptyState", mockup `docs/mockups/users/components/F055_EmptyState.png`
 * (issue #284, épica #24 F-005.5). Único componente permitido para
 * secciones sin datos (CLAUDE.md "EMPTY STATES") — nunca diseñar un estado
 * vacío específico para una pantalla.
 */
export default function EmptyState({ icono, titulo, descripcion, primario, secundario, compacta = false, sinMarco = false }: EmptyStateProps) {
  const botones = (primario || secundario) && (
    <div className={compacta ? 'flex shrink-0 items-center gap-2' : 'flex flex-col gap-2 sm:flex-row'}>
      {secundario && (
        <SecondaryButton type="button" onClick={secundario.onClick} className="flex items-center justify-center gap-2">
          {secundario.icono}
          {secundario.label}
        </SecondaryButton>
      )}
      {primario && (
        <PrimaryButton type="button" onClick={primario.onClick} className="flex items-center justify-center gap-2">
          {primario.icono}
          {primario.label}
        </PrimaryButton>
      )}
    </div>
  )

  if (compacta) {
    const marcoCompacta = sinMarco ? 'py-2' : 'rounded-lg border border-line bg-surface p-4'
    return (
      <div className={`flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between ${marcoCompacta}`}>
        <div className="flex items-center gap-3">
          <span aria-hidden="true">{icono}</span>
          <div>
            <h3 className="font-display text-base font-bold uppercase text-ink">{titulo}</h3>
            {descripcion && <p className="font-body text-sm text-text-secondary">{descripcion}</p>}
          </div>
        </div>
        {botones}
      </div>
    )
  }

  return (
    <div
      className={`flex flex-col items-center justify-center gap-4 text-center ${
        sinMarco ? 'px-2 py-6' : 'rounded-lg border border-line bg-surface px-6 py-12'
      }`}
    >
      <span aria-hidden="true">{icono}</span>
      <div>
        <h3 className="font-display text-lg font-bold uppercase text-ink md:text-2xl">{titulo}</h3>
        {descripcion && <p className="mx-auto mt-1 max-w-sm font-body text-sm text-text-secondary">{descripcion}</p>}
      </div>
      {botones}
    </div>
  )
}

import { ReactNode } from 'react'
import { ChevronRight, Eye, Pencil, Trash2, MoreVertical, Phone, Mail, MapPin, Users } from 'lucide-react'
import StatusBadge from './StatusBadge'
import PrimaryButton from './PrimaryButton'
import SecondaryButton from './SecondaryButton'

export type DataCardDato = { icono: ReactNode; etiqueta: string; valor: string }

type DataCardProps = {
  /** `completa` por defecto. */
  variante?: 'completa' | 'compacta' | 'pequena'
  foto: string | null
  iniciales: string
  estadoLabel: string
  /** El llamador traduce su estado de negocio al tono — mismo criterio que StatusBadge. */
  tono?: 'exito' | 'advertencia' | 'error' | 'neutral'
  nombre: string
  /** Ya compuesto por quien llama, p. ej. "Alevín B · 12 años" — igual que PersonHeader#subtitulo. */
  subtitulo?: string
  /** `compacta`/`pequena`: toda la tarjeta navega ahí (`ChevronRight` en la cabecera). */
  href?: string
  /** Solo `completa`. */
  telefono?: string | null
  email?: string | null
  direccion?: string | null
  /**
   * `completa`: icono + etiqueta + valor, hasta 4, en cuadrícula.
   * `compacta`: icono + valor (sin etiqueta), hasta 3, en fila.
   * Sin uso en `pequena`.
   */
  datos?: DataCardDato[]
  /**
   * "Información adicional" — solo `completa`, solo Familia (issue #283:
   * Estado académico/Notas quedan fuera de alcance, sin tabla que los
   * respalde en la épica #24, así que no tienen prop propia).
   */
  familia?: { texto: string; href?: string }
  /** Solo `completa`. */
  onVerFicha?: () => void
  onEditar?: () => void
  onEliminar?: () => void
  onMenu?: () => void
  /**
   * Slot adicional para integraciones reales que no caben en la anatomía
   * del mockup (p. ej. las acciones de fila ya existentes en
   * PersonasExplorer) — mismo precedente que `TrainingCard#contenidoExtra`.
   * En `completa` se muestra junto a `onMenu`; en `compacta`/`pequena`, como
   * fila final con separador superior.
   */
  acciones?: ReactNode
}

/**
 * Tarjeta de resumen de persona — componente contractual, ver
 * docs/DESIGN.md §20.15, mockup
 * `public/Mocks/users/components/F055_DataCard.png` (issue #283, épica #24
 * F-005.5). Tres variantes: completa, compacta, pequena — mismos datos,
 * nunca reinterpretadas entre sí.
 */
export default function DataCard({
  variante = 'completa',
  foto,
  iniciales,
  estadoLabel,
  tono = 'neutral',
  nombre,
  subtitulo,
  href,
  telefono,
  email,
  direccion,
  datos = [],
  familia,
  onVerFicha,
  onEditar,
  onEliminar,
  onMenu,
  acciones,
}: DataCardProps) {
  const tamanoFoto = variante === 'completa' ? 'h-16 w-16' : variante === 'compacta' ? 'h-14 w-14' : 'h-12 w-12'

  const avatar = (
    <div className={`flex ${tamanoFoto} shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-marfil`}>
      {foto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={foto} alt="" className="h-full w-full object-cover" />
      ) : (
        <span className="font-display text-sm font-bold text-text-secondary">{iniciales}</span>
      )}
    </div>
  )

  const identidad = (
    <div className="min-w-0">
      <p className="font-display text-lg font-bold leading-tight text-ink">{nombre}</p>
      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
        <StatusBadge label={estadoLabel} tono={tono} />
        {subtitulo && <span className="font-body text-xs text-text-secondary">{subtitulo}</span>}
      </div>
    </div>
  )

  if (variante === 'pequena') {
    const contenido = (
      <div className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3">
        {avatar}
        {identidad}
        {href && <ChevronRight size={18} className="ml-auto shrink-0 text-club" aria-hidden="true" />}
      </div>
    )
    return href ? (
      <a href={href} className="block">
        {contenido}
      </a>
    ) : (
      contenido
    )
  }

  if (variante === 'compacta') {
    const cabecera = (
      <div className="flex items-center gap-3">
        {avatar}
        <div className="min-w-0 flex-1">{identidad}</div>
        {href && <ChevronRight size={18} className="shrink-0 text-club" aria-hidden="true" />}
      </div>
    )
    return (
      <div className="rounded-lg border border-line bg-surface p-3">
        {href ? (
          <a href={href} className="block">
            {cabecera}
          </a>
        ) : (
          cabecera
        )}

        {datos.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3">
            {datos.slice(0, 3).map((dato, i) => (
              <span key={i} className="flex items-center gap-1.5 font-body text-xs text-text-secondary">
                <span aria-hidden="true">{dato.icono}</span>
                {dato.valor}
              </span>
            ))}
          </div>
        )}

        {acciones && <div className="mt-3 flex items-center justify-end gap-1 border-t border-line pt-2">{acciones}</div>}
      </div>
    )
  }

  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-1 items-start gap-4">
          {avatar}
          <div className="min-w-0">
            <StatusBadge label={estadoLabel} tono={tono} />
            <p className="mt-1 font-display text-xl font-bold leading-tight text-ink">{nombre}</p>
            {subtitulo && <p className="font-body text-sm text-text-secondary">{subtitulo}</p>}

            <div className="mt-2 flex flex-col gap-1">
              {telefono && (
                <a href={`tel:${telefono}`} className="flex items-center gap-1.5 font-body text-sm text-text-secondary hover:text-ink">
                  <Phone size={16} className="shrink-0" aria-hidden="true" />
                  {telefono}
                </a>
              )}
              {email && (
                <a href={`mailto:${email}`} className="flex items-center gap-1.5 font-body text-sm text-text-secondary hover:text-ink">
                  <Mail size={16} className="shrink-0" aria-hidden="true" />
                  {email}
                </a>
              )}
              {direccion && (
                <span className="flex items-center gap-1.5 font-body text-sm text-text-secondary">
                  <MapPin size={16} className="shrink-0" aria-hidden="true" />
                  {direccion}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {acciones}
          {onMenu && (
            <button
              type="button"
              onClick={onMenu}
              aria-label="Más opciones"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-text-secondary hover:bg-marfil"
            >
              <MoreVertical size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {datos.length > 0 && (
        <div className="mt-4 flex divide-x divide-line rounded-lg bg-marfil p-3">
          {datos.slice(0, 4).map((dato, i) => (
            <div key={i} className="flex flex-1 items-start gap-2 px-3 first:pl-0">
              <span className="shrink-0 text-text-secondary" aria-hidden="true">
                {dato.icono}
              </span>
              <span className="flex flex-col">
                <span className="font-body text-xs text-text-secondary">{dato.etiqueta}</span>
                <span className="font-body text-sm font-medium text-ink">{dato.valor}</span>
              </span>
            </div>
          ))}
        </div>
      )}

      {familia && (
        <div className="mt-3">
          <p className="mb-1.5 font-body text-xs font-semibold text-text-secondary">Información adicional</p>
          {familia.href ? (
            <a
              href={familia.href}
              className="flex items-center gap-2 rounded-lg bg-info/10 px-3 py-2 font-body text-sm text-info hover:bg-info/20"
            >
              <Users size={18} className="shrink-0" aria-hidden="true" />
              <span className="flex-1">
                Familia
                <br />
                <span className="font-medium">{familia.texto}</span>
              </span>
              <ChevronRight size={16} className="shrink-0" aria-hidden="true" />
            </a>
          ) : (
            <div className="flex items-center gap-2 rounded-lg bg-info/10 px-3 py-2 font-body text-sm text-info">
              <Users size={18} className="shrink-0" aria-hidden="true" />
              <span>
                Familia
                <br />
                <span className="font-medium">{familia.texto}</span>
              </span>
            </div>
          )}
        </div>
      )}

      {(onVerFicha || onEditar || onEliminar) && (
        <div className="mt-4 flex flex-col gap-2 border-t border-line pt-4 sm:flex-row">
          {onVerFicha && (
            <PrimaryButton type="button" onClick={onVerFicha} className="flex items-center justify-center gap-2 sm:flex-1">
              <Eye size={18} aria-hidden="true" />
              Ver ficha
            </PrimaryButton>
          )}
          {onEditar && (
            <SecondaryButton type="button" onClick={onEditar} className="flex items-center justify-center gap-2">
              <Pencil size={18} aria-hidden="true" />
              Editar
            </SecondaryButton>
          )}
          {onEliminar && (
            <SecondaryButton type="button" onClick={onEliminar} className="flex items-center justify-center gap-2">
              <Trash2 size={18} aria-hidden="true" />
              Eliminar
            </SecondaryButton>
          )}
        </div>
      )}
    </div>
  )
}

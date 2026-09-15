import { ReactNode } from 'react'
import { Camera, ChevronRight, MapPin, Mail, Phone, Pencil, MoreHorizontal, Users, CalendarDays, FileText } from 'lucide-react'
import StatusBadge from './StatusBadge'
import VolleyballIcon from './VolleyballIcon'

type PersonHeaderProps = {
  foto: string | null
  iniciales: string
  onCambiarFoto?: () => void
  estadoLabel: string
  activo: boolean
  nombre: string
  /** Ya compuesto por quien llama, p. ej. "Alevín B · 12 años" — el componente no conoce categorías ni cálculo de edad. */
  subtitulo?: string
  telefono?: string | null
  email?: string | null
  direccion?: string | null
  equipoNombre?: string | null
  /** Si se indica, la fila "Equipo" navega ahí (`ChevronRight`) — sin ella es texto plano, igual que TrainingCard#equipoHref: no prometas un destino que no existe. */
  equipoHref?: string
  /** Ya formateada por quien llama, p. ej. "03/06/2013 (12 años)". */
  fechaNacimiento?: string | null
  dni?: string | null
  dorsal?: number | null
  /** Ya formateada por quien llama, p. ej. "Receptora / Atacante" para varias posiciones. */
  posicion?: string | null
  onEditar?: () => void
  onMenu?: () => void
  acciones?: ReactNode
}

/**
 * Cabecera de ficha de persona (deportista, entrenador, etc.) — componente
 * contractual, ver docs/DESIGN.md §20.14, mockup
 * `public/Mocks/users/components/F055_PersonHeader.png`. Solo la pestaña
 * "Datos personales" (issue #282): las pestañas Rendimiento/Entrenamientos/
 * Material/Documentación del mockup no tienen Feature que las respalde en
 * la épica #24 y no se renderizan, ni como placeholder.
 *
 * Los campos de información deportiva (equipo/dorsal/posición) son
 * opcionales porque una ficha de Entrenador o Familia no los tiene — el
 * mismo componente se reutiliza tal cual, sin variantes.
 */
export default function PersonHeader({
  foto,
  iniciales,
  onCambiarFoto,
  estadoLabel,
  activo,
  nombre,
  subtitulo,
  telefono,
  email,
  direccion,
  equipoNombre,
  equipoHref,
  fechaNacimiento,
  dni,
  dorsal,
  posicion,
  onEditar,
  onMenu,
  acciones,
}: PersonHeaderProps) {
  const tieneInfoDeportiva = !!equipoNombre || !!dorsal || !!posicion

  const pillEquipo = (
    <span className="inline-flex items-center rounded-full bg-info/10 px-2 py-0.5 font-body text-xs font-medium text-info">
      {equipoNombre}
    </span>
  )

  const filaEquipo = equipoNombre && (
    <FilaDato icono={<VolleyballIcon size={18} />} etiqueta="Equipo">
      {equipoHref ? <a href={equipoHref}>{pillEquipo}</a> : pillEquipo}
    </FilaDato>
  )

  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-1 items-start gap-4">
          <div className="relative shrink-0">
            <div className="h-16 w-16 overflow-hidden rounded-full border border-line bg-marfil md:h-20 md:w-20">
              {foto ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={foto} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center font-display text-xl font-bold text-text-secondary">
                  {iniciales}
                </span>
              )}
            </div>
            {onCambiarFoto && (
              <button
                type="button"
                onClick={onCambiarFoto}
                aria-label="Cambiar foto"
                className="absolute bottom-0 right-0 flex h-6 w-6 items-center justify-center rounded-full border border-line bg-club text-white"
              >
                <Camera size={12} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="min-w-0">
            <StatusBadge label={estadoLabel} tono={activo ? 'exito' : 'neutral'} />
            <p className="mt-1 font-display text-2xl font-bold leading-tight text-ink">{nombre}</p>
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

        <div className="hidden shrink-0 flex-col gap-3 md:flex md:w-64">
          {filaEquipo}
          {fechaNacimiento && (
            <FilaDato icono={<CalendarDays size={18} aria-hidden="true" />} etiqueta="Fecha de nacimiento">
              {fechaNacimiento}
            </FilaDato>
          )}
          {dni && (
            <FilaDato icono={<FileText size={18} aria-hidden="true" />} etiqueta="DNI">
              {dni}
            </FilaDato>
          )}
        </div>

        {(dorsal != null || posicion) && (
          <div className="hidden shrink-0 flex-col gap-2 md:flex">
            {dorsal != null && (
              <div className="rounded-lg bg-success/10 px-4 py-2">
                <p className="font-body text-xs text-text-secondary">Dorsal</p>
                <p className="flex items-center gap-1.5 font-display text-xl font-bold text-club">
                  <VolleyballIcon size={18} />
                  {dorsal}
                </p>
              </div>
            )}
            {posicion && (
              <FilaDato icono={<Users size={18} />} etiqueta="Posición">
                {posicion}
              </FilaDato>
            )}
          </div>
        )}

        <div className="flex shrink-0 items-center gap-2">
          {acciones}
          {onEditar && (
            <button
              type="button"
              onClick={onEditar}
              className="hidden h-9 items-center gap-1.5 rounded-lg border border-line px-3 font-body text-sm text-info hover:bg-marfil md:flex"
            >
              <Pencil size={16} aria-hidden="true" />
              Editar
            </button>
          )}
          {onMenu && (
            <button
              type="button"
              onClick={onMenu}
              aria-label="Más opciones"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-text-secondary hover:bg-marfil"
            >
              <MoreHorizontal size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Móvil: mismos datos en columna, sin las cajas de Dorsal/Fecha/DNI en fila — ver docs/DESIGN.md §20.14. Sin ChevronRight salvo en Equipo: ninguna otra fila despliega ni navega a nada (confirmado con el usuario, issue #282). */}
      <div className="mt-4 flex flex-col gap-3 md:hidden">
        {tieneInfoDeportiva && (
          <div className="flex gap-2">
            {dorsal != null && (
              <div className="flex-1 rounded-lg bg-success/10 px-3 py-2">
                <p className="font-body text-xs text-text-secondary">Dorsal</p>
                <p className="flex items-center gap-1.5 font-display text-lg font-bold text-club">
                  <VolleyballIcon size={16} />
                  {dorsal}
                </p>
              </div>
            )}
            {posicion && (
              <div className="flex-1 rounded-lg bg-info/10 px-3 py-2">
                <p className="flex items-center gap-1.5 font-body text-xs text-text-secondary">
                  <Users size={14} aria-hidden="true" />
                  Posición
                </p>
                <p className="font-body text-sm font-semibold text-ink">{posicion}</p>
              </div>
            )}
          </div>
        )}

        {fechaNacimiento && (
          <p className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 font-body text-sm text-ink">
            <CalendarDays size={18} aria-hidden="true" />
            {fechaNacimiento}
          </p>
        )}

        {dni && (
          <p className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 font-body text-sm text-ink">
            <FileText size={18} aria-hidden="true" />
            DNI: {dni}
          </p>
        )}

        {equipoNombre && (
          <div className="rounded-lg bg-info/10 px-3 py-2">
            {equipoHref ? (
              <a href={equipoHref} className="flex items-center justify-between gap-2">
                <FilaEquipoMovil>{equipoNombre}</FilaEquipoMovil>
                <ChevronRight size={16} className="shrink-0 text-info" aria-hidden="true" />
              </a>
            ) : (
              <FilaEquipoMovil>{equipoNombre}</FilaEquipoMovil>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function FilaEquipoMovil({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <VolleyballIcon size={18} className="shrink-0 text-info" />
      <span className="flex flex-col text-left">
        <span className="font-body text-xs text-text-secondary">Equipo</span>
        <span className="font-body text-sm font-semibold text-info">{children}</span>
      </span>
    </span>
  )
}

function FilaDato({ icono, etiqueta, children }: { icono: ReactNode; etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-marfil text-text-secondary">{icono}</span>
      <span className="flex flex-col">
        <span className="font-body text-xs text-text-secondary">{etiqueta}</span>
        <span className="font-body text-sm font-medium text-ink">{children}</span>
      </span>
    </div>
  )
}

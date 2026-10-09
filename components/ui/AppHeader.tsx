import { ReactNode } from 'react'
import { Bell, Menu } from 'lucide-react'
import { partirNombreClub } from '@/lib/partirNombreClub'
import type { Club } from '@/lib/club'
import EscudoClub from './EscudoClub'

type AppHeaderProps = {
  /** Nombre, nombre corto y escudo, editables en Ajustes › Identidad (feature #672). */
  club: Pick<Club, 'nombre' | 'nombreCorto' | 'escudoUrl'>
  nombre?: string
  acciones?: ReactNode
  /**
   * No hay ninguna funcionalidad de notificaciones implementada todavía —
   * el icono solo se muestra si el llamador pasa un manejador real, para no
   * insinuar una función que no existe (ver docs/DESIGN.md §8, que sí
   * incluye "Notificaciones" en la anatomía de la cabecera).
   */
  onNotificaciones?: () => void
  /**
   * Pliega/expande el `AdminSidebar` (issue #321; también en Entrenador
   * desde la issue #565) — solo lo pasa `AppLayout` cuando hay `sidebar`,
   * y solo tiene sentido en desktop/tablet (oculto en móvil, donde no se
   * muestra sidebar).
   */
  onToggleSidebar?: () => void
}

/**
 * Escudo + nombre del club + usuario + notificaciones — ver docs/DESIGN.md
 * §8. Fondo verde oscuro, altura ~72px, sin degradados.
 */
export default function AppHeader({ club, nombre, acciones, onNotificaciones, onToggleSidebar }: AppHeaderProps) {
  const { generico, propio } = partirNombreClub(club.nombre, club.nombreCorto)
  return (
    <header className="flex h-[72px] items-center gap-3 bg-club px-4 md:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white">
          <EscudoClub url={club.escudoUrl} tamano={40} />
        </span>
        <span className="min-w-0 leading-tight text-white">
          {generico && (
            <span className="block truncate font-display text-[11px] uppercase tracking-[0.12em] text-white/80">
              {generico}
            </span>
          )}
          <span className="block truncate font-display text-base font-bold uppercase tracking-wide">
            {propio}
          </span>
        </span>
      </div>

      {onToggleSidebar && (
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Plegar u expandir el menú"
          className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full text-white hover:bg-white/10 md:flex"
        >
          <Menu size={20} />
        </button>
      )}

      <div className="flex flex-1 items-center justify-end gap-3">
        {nombre && <span className="hidden text-sm font-body text-white sm:block">Hola, {nombre}</span>}
        {onNotificaciones && (
          <button
            type="button"
            onClick={onNotificaciones}
            aria-label="Notificaciones"
            className="flex h-9 w-9 items-center justify-center rounded-full text-white hover:bg-white/10"
          >
            <Bell size={20} />
          </button>
        )}
        {acciones}
      </div>
    </header>
  )
}

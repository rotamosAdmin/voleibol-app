import { ReactNode } from 'react'
import { Bell, Menu } from 'lucide-react'
import { partirNombreClub } from '@/lib/partirNombreClub'
import type { Club } from '@/lib/club'
import type { UsuarioCabecera } from '@/lib/cuentaPropia'
import EscudoClub from './EscudoClub'
import MenuUsuario from './MenuUsuario'

type AppHeaderProps = {
  /** Nombre, nombre corto y escudo, editables en Ajustes › Identidad (feature #672). */
  club: Pick<Club, 'nombre' | 'nombreCorto' | 'escudoUrl'> & {
    /** Texto alternativo del escudo cuando la cabecera no es la del club (la de una liga: su logotipo). */
    escudoAlt?: string
  }
  /**
   * Persona de la sesión: avatar con iniciales, nombre y rol que abre "Mi
   * cuenta" / "Cerrar sesión" (`MenuUsuario`, feature #723). Sin él (login,
   * privacidad, 404), la cabecera no muestra perfil.
   */
  usuario?: UsuarioCabecera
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
export default function AppHeader({ club, usuario, acciones, onNotificaciones, onToggleSidebar }: AppHeaderProps) {
  const { generico, propio } = partirNombreClub(club.nombre, club.nombreCorto)
  return (
    <header className="flex h-[72px] items-center gap-3 bg-club px-4 md:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white">
          <EscudoClub url={club.escudoUrl} tamano={40} alt={club.escudoAlt} />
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

      <div className="flex min-w-0 flex-1 items-center justify-end gap-3">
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
        {usuario && <MenuUsuario usuario={usuario} />}
      </div>
    </header>
  )
}

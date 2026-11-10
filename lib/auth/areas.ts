import type { IdentidadUsuario } from '@/lib/auth/roles'
import { puede, type Permiso } from '@/lib/auth/permisos'

/**
 * Áreas propias de entrenador, deportista y familia (feature #613): una
 * persona con varios de esos roles entra en todas y cambia entre ellas con el
 * selector de área (`SelectorArea`). El orden es el del selector y el de
 * aterrizaje de `rutaInicial()`.
 */
export type Area = 'entrenador' | 'deportista' | 'familia'

export const AREAS: Record<Area, { href: string; etiqueta: string; permiso: Permiso }> = {
  entrenador: { href: '/entrenador', etiqueta: 'Entrenador', permiso: 'accederEntrenador' },
  deportista: { href: '/deportista', etiqueta: 'Mi actividad', permiso: 'accederDeportista' },
  familia: { href: '/familia', etiqueta: 'Familia', permiso: 'accederFamilia' },
}

/** Las áreas a las que puede entrar la identidad, en el orden del selector. */
export function areasDe(identidad: IdentidadUsuario | null): Area[] {
  return (Object.keys(AREAS) as Area[]).filter((area) => puede(identidad, AREAS[area].permiso))
}

/**
 * Redirección del layout de un área (para `cargarLayoutArea`): solo expulsa a
 * quien no tiene su permiso (a `/`, que lo lleva a su área con
 * `rutaInicial()`), nunca a quien además tiene otra área. Quien gestiona lo
 * deportivo (admin, director técnico) sigue yendo a `/admin`: la navegación
 * multirol de Administración no está resuelta todavía.
 */
export function redireccionArea(area: Area) {
  return (identidad: IdentidadUsuario | null): string | null => {
    if (puede(identidad, 'gestionarDeportivo')) return '/admin'
    if (!identidad || !puede(identidad, AREAS[area].permiso)) return '/'
    return null
  }
}

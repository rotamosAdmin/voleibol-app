import { redirect } from 'next/navigation'
import type { PoolClient } from 'pg'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad, type IdentidadUsuario, type Rol } from '@/lib/auth/roles'

/**
 * Matriz de permisos por rol (feature #581, épica #572 · Compliance RGPD):
 * principio de mínimo acceso — cada rol solo ve lo que necesita. Punto
 * único de decisión: layouts, páginas, Server Actions y Route Handlers
 * preguntan por un permiso, nunca por un rol concreto.
 *
 * - `accederAdmin`: entrar en /admin (el menú se filtra con el resto).
 * - `gestionarDeportivo` (feature #603): lo deportivo de /admin — resumen,
 *   temporadas (equipos, plantillas, horarios, partidos, competiciones),
 *   cuadrante e importar/exportar horarios, reasignaciones y estadísticas.
 * - `verPabellones` (feature #603): Admin › Pabellones y canchas en solo
 *   lectura; editarlos pide `gestionarClub`.
 * - `accederOperaciones` (feature #603): Admin › Operaciones — resolver,
 *   reabrir, reasignar y crear tareas. Sin `gestionarClub`, solo las que le
 *   afectan (`lib/operaciones/visibilidad.ts`).
 * - `gestionarBalones` (feature #604): el inventario de balones V4000/V5000
 *   de cada cancha en Admin › Pabellones — el resto del pabellón, con
 *   `gestionarClub`.
 * - `verEstadisticas` (feature #604): Admin › Estadísticas, en solo lectura.
 * - `gestionarClub`: lo que queda solo para el admin fuera de Personas —
 *   editar pabellones, canchas y cierres, ver todas las operaciones,
 *   eliminarlas y configurar las alertas.
 * - `gestionarPersonas`: Admin › Personas — contacto, DNI, altas,
 *   edición e invitaciones de deportistas, familias y entrenadores.
 * - `gestionarAdministradores`: dar de alta a un admin o a una secretaria.
 * - `suprimirPersonas`: suprimir (anonimizar y bloquear) los datos de una
 *   persona (feature #585). Es irreversible: solo el admin. Dar de baja y
 *   exportar van con `gestionarPersonas`.
 * - `accederEntrenador`/`accederDeportista`/`accederFamilia`: las áreas
 *   propias de cada rol.
 * - `verContactoDeportistas` (feature #605): la edad y el teléfono del
 *   tutor de los deportistas de los equipos que entrena (detalle de "Mis
 *   equipos"); nunca su DNI, fecha de nacimiento completa, dirección ni email.
 *
 * - `accederArbitro` (feature #831): el área /arbitro — jornadas y partidos
 *   de todas las ligas, sin ningún dato personal de deportistas.
 * - `introducirResultadosLiga` (feature #831): llevar un partido de liga
 *   (empezar, anotar sets, finalizar). Anular un no presentado es del
 *   organizador (`gestionarDeportivo`).
 * - `corregirPartidoFinalizadoLiga` (feature #1019): devolver a «en curso» un
 *   partido de liga finalizado para corregirlo, tras confirmarlo. Solo el
 *   admin: ni el árbitro ni el director técnico.
 *
 * El DNI se muestra enmascarado a todos (`enmascararDni`, lib/dni.ts); solo
 * quien tiene `gestionarPersonas` lo recibe completo, y solo al editar.
 *
 * `responsable_material` (feature #604): balones, estadísticas y las
 * operaciones de material (`lib/operaciones/visibilidad.ts`). `tesorero`
 * no tiene todavía ningún permiso: llega con el módulo de cuotas. Las mismas
 * reglas, para RLS, en las funciones SQL `es_admin()`,
 * `puede_gestionar_personas()`, `puede_gestionar_deportivo()` y
 * `puede_ver_estadisticas()`.
 */
export type Permiso =
  | 'accederAdmin'
  | 'gestionarDeportivo'
  | 'verPabellones'
  | 'accederOperaciones'
  | 'gestionarBalones'
  | 'verEstadisticas'
  | 'gestionarClub'
  | 'gestionarPersonas'
  | 'gestionarAdministradores'
  | 'suprimirPersonas'
  | 'accederEntrenador'
  | 'accederDeportista'
  | 'accederFamilia'
  | 'verContactoDeportistas'
  | 'accederArbitro'
  | 'introducirResultadosLiga'
  | 'corregirPartidoFinalizadoLiga'

export const PERMISOS_POR_ROL: Record<Rol, readonly Permiso[]> = {
  admin: [
    'accederAdmin',
    'gestionarDeportivo',
    'verPabellones',
    'accederOperaciones',
    'gestionarBalones',
    'verEstadisticas',
    'gestionarClub',
    'gestionarPersonas',
    'gestionarAdministradores',
    'suprimirPersonas',
    'introducirResultadosLiga',
    'corregirPartidoFinalizadoLiga',
  ],
  secretaria: ['accederAdmin', 'gestionarPersonas'],
  director_tecnico: ['accederAdmin', 'gestionarDeportivo', 'verPabellones', 'accederOperaciones', 'verEstadisticas', 'introducirResultadosLiga'],
  tesorero: [],
  responsable_material: ['accederAdmin', 'verPabellones', 'gestionarBalones', 'accederOperaciones', 'verEstadisticas'],
  arbitro: ['accederArbitro', 'introducirResultadosLiga'],
  entrenador: ['accederEntrenador', 'verContactoDeportistas'],
  tutor: ['accederFamilia'],
  deportista: ['accederDeportista'],
}

export function rolesConPermiso(permiso: Permiso): Rol[] {
  return (Object.keys(PERMISOS_POR_ROL) as Rol[]).filter((rol) => PERMISOS_POR_ROL[rol].includes(permiso))
}

export function tienePermiso(roles: readonly Rol[], permiso: Permiso): boolean {
  return roles.some((rol) => PERMISOS_POR_ROL[rol]?.includes(permiso))
}

export function puede(identidad: IdentidadUsuario | null, permiso: Permiso): boolean {
  return tienePermiso(identidad?.roles ?? [], permiso)
}

/**
 * Ruta de aterrizaje tras iniciar sesión (app/page.tsx). Una persona con
 * varios roles aterriza en el primero de esta lista, pero conserva acceso
 * al resto (cada layout solo expulsa a quien no tiene su permiso).
 */
export function rutaInicial(identidad: IdentidadUsuario | null): string {
  if (puede(identidad, 'gestionarDeportivo')) return '/admin'
  if (puede(identidad, 'gestionarPersonas')) return '/admin/personas'
  // Responsable de material (feature #604): su trabajo diario son las
  // incidencias de material.
  if (puede(identidad, 'accederOperaciones')) return '/admin/operaciones'
  // Árbitro (feature #831): su área son los partidos de liga.
  if (puede(identidad, 'accederArbitro')) return '/arbitro'
  if (puede(identidad, 'accederEntrenador')) return '/entrenador'
  // deportista/tutor no son excluyentes entre sí (issue #305): con ambos
  // roles se aterriza en deportista y el selector de área (feature #613) lleva a Familia.
  if (puede(identidad, 'accederDeportista')) return '/deportista'
  if (puede(identidad, 'accederFamilia')) return '/familia'
  // Cualquier otro rol (tesorero) o ninguno: sin área propia (bugfix #653 —
  // antes iba a /entrenador, que ya expulsa a quien no tiene su permiso).
  return '/sin-acceso'
}

/**
 * Para Server Actions y Route Handlers, con la misma conexión `pg`/el mismo
 * `client` que ya usa el llamante (dentro de `conTransaccion(..., usuarioId)`):
 * lee los roles del usuario de `app.current_user_id`. El llamante decide qué
 * hacer si no tiene el permiso — cada call site conserva su contrato de
 * retorno (techdebt #411, antes `comprobarEsAdmin`).
 */
export async function comprobarPermiso(client: PoolClient, permiso: Permiso): Promise<boolean> {
  const { rows } = await client.query<{ rol: Rol }>(
    `select pr.rol
       from usuarios u
       join persona_roles pr on pr.persona_id = u.persona_id
      where u.id = app_current_user_id()`
  )
  return tienePermiso(
    rows.map((fila) => fila.rol),
    permiso
  )
}

/**
 * Roles que entran en Administración (admin, secretaria, director técnico
 * desde la feature #603 y responsable de material desde la #604): solo los da de alta o edita quien tiene
 * `gestionarAdministradores`.
 */
export const ROLES_DE_ADMINISTRACION: readonly Rol[] = rolesConPermiso('accederAdmin')

/**
 * `gestionarPersonas` sobre unas personas concretas: una secretaria no puede
 * editar ni desactivar a un admin, a otra secretaria, a un director
 * técnico ni a un responsable de material — si pudiera cambiar
 * su email de login, le bastaría "recuperar contraseña" para quedarse con la
 * cuenta. `personaIds` vacío equivale a `comprobarPermiso(client, 'gestionarPersonas')`.
 */
export async function comprobarPermisoSobrePersonas(client: PoolClient, personaIds: string[]): Promise<boolean> {
  if (!(await comprobarPermiso(client, 'gestionarPersonas'))) return false
  if (await comprobarPermiso(client, 'gestionarAdministradores')) return true
  const { rows } = await client.query(
    'select 1 from persona_roles where persona_id = any($1::uuid[]) and rol = any($2::text[]) limit 1',
    [personaIds, ROLES_DE_ADMINISTRACION]
  )
  return rows.length === 0
}

/**
 * Para páginas: sin el permiso, redirige a la ruta de aterrizaje del
 * usuario (p. ej. una secretaria que abre /admin/temporadas vuelve a
 * /admin/personas). El layout ya ha redirigido a /login sin sesión.
 */
export async function exigirPermiso(permiso: Permiso): Promise<IdentidadUsuario> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')
  const identidad = await obtenerIdentidad(usuarioId)
  if (!identidad || !puede(identidad, permiso)) redirect(rutaInicial(identidad))
  return identidad
}

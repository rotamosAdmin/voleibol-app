import { tienePermiso, type Permiso } from './permisos'
import type { Rol } from './roles'

/**
 * Roles de "Equipo de administración" de Ajustes › Administrador (feature
 * #675): las personas con alguno de ellos no tienen otra pantalla en la que
 * editarse si no son también entrenador, deportista o tutor.
 */
export const ROLES_EQUIPO_ADMINISTRACION: readonly Rol[] = [
  'admin',
  'secretaria',
  'director_tecnico',
  'responsable_material',
  'tesorero',
]

export const NOMBRE_ROL: Record<Rol, string> = {
  admin: 'Administrador',
  secretaria: 'Secretaría',
  director_tecnico: 'Director técnico',
  tesorero: 'Tesorería',
  responsable_material: 'Responsable de material',
  arbitro: 'Árbitro',
  entrenador: 'Entrenador',
  tutor: 'Tutor',
  deportista: 'Deportista',
}

/**
 * Qué permite cada permiso, en palabras (feature #675) — el resumen de una
 * persona en Ajustes › Administrador. Mismo alcance que la descripción de
 * `lib/auth/permisos.ts`. Sin `accederDeportista`/`accederFamilia`: son la
 * vista propia de un deportista o un tutor, no un privilegio de gestión.
 */
const PRIVILEGIOS: { permiso: Permiso; texto: string }[] = [
  { permiso: 'accederAdmin', texto: 'Entrar en Administración' },
  { permiso: 'gestionarDeportivo', texto: 'Temporadas, equipos, horarios, cuadrante y partidos' },
  { permiso: 'gestionarPersonas', texto: 'Personas: altas, datos de contacto y DNI' },
  { permiso: 'gestionarAdministradores', texto: 'Dar de alta administradores y secretaría' },
  { permiso: 'suprimirPersonas', texto: 'Suprimir los datos de una persona' },
  { permiso: 'accederOperaciones', texto: 'Operaciones' },
  { permiso: 'verPabellones', texto: 'Ver pabellones y canchas' },
  { permiso: 'gestionarBalones', texto: 'Inventario de balones' },
  { permiso: 'verEstadisticas', texto: 'Estadísticas' },
  { permiso: 'gestionarClub', texto: 'Ajustes del club, pabellones y alertas' },
  { permiso: 'introducirResultadosLiga', texto: 'Resultados de los partidos de liga' },
  { permiso: 'corregirPartidoFinalizadoLiga', texto: 'Corregir un partido de liga finalizado' },
  { permiso: 'accederEntrenador', texto: 'Vista de entrenador' },
  { permiso: 'verContactoDeportistas', texto: 'Contacto de los tutores de sus equipos' },
]

/** Privilegios que dan `roles` y los que no, en el orden de `PRIVILEGIOS`. */
export function privilegiosDe(roles: readonly Rol[]): { puede: string[]; noPuede: string[] } {
  const puede: string[] = []
  const noPuede: string[] = []
  for (const { permiso, texto } of PRIVILEGIOS) {
    ;(tienePermiso(roles, permiso) ? puede : noPuede).push(texto)
  }
  return { puede, noPuede }
}

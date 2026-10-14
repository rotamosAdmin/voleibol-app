import { conTransaccion, conTransaccionSistema } from '@/lib/db/conTransaccion'
import type { IdentidadUsuario, Rol } from '@/lib/auth/roles'
import { NOMBRE_ROL, privilegiosDe } from '@/lib/auth/privilegios'
import { personasConEmailDeRecuperacion } from '@/lib/auth/recuperacion'
import { emailPendienteDeConfirmar } from '@/lib/auth/tokens'
import { inicialesDe } from '@/lib/inicialesPersona'
import { cerrarSesion } from '@/lib/actions/auth'

/**
 * Una persona con (o sin) cuenta tal como la muestran "Mi cuenta" (feature
 * #723) y Ajustes › Administrador (feature #675). Nunca lleva contraseñas,
 * hashes ni tokens: solo si existen.
 */
export type PersonaCuenta = {
  personaId: string
  nombre: string
  nombrePila: string
  primerApellido: string
  segundoApellido: string | null
  /** "Administrador", "Secretaría · Entrenador"… */
  roles: string[]
  tieneCuenta: boolean
  email: string | null
  username: string | null
  tieneContrasena: boolean
  tieneGoogle: boolean
  tieneEmailRecuperacion: boolean
  privilegios: { puede: string[]; noPuede: string[] }
  telefono: string | null
  emailContacto: string | null
  direccion: string | null
}

/** La cuenta de la sesión, con el correo pendiente de confirmar si lo hay. */
export type CuentaPropia = PersonaCuenta & { emailPendiente: string | null }

export type FilaPersonaCuenta = {
  persona_id: string
  nombre: string
  nombre_pila: string
  primer_apellido: string
  segundo_apellido: string | null
  roles: Rol[]
  usuario_id: string | null
  email: string | null
  username: string | null
  tiene_contrasena: boolean
  tiene_google: boolean
  telefono: string | null
  email_contacto: string | null
  direccion: string | null
}

/**
 * Columnas y joins de `FilaPersonaCuenta` (alias `p` persona, `u` usuario,
 * `pr` roles); quien la usa añade su `where` y cierra con
 * `group by p.id, u.id`. Los métodos de acceso son los reales de la cuenta
 * (`password_hash`/`google_id`), solo si existen.
 */
export const SELECT_PERSONA_CUENTA = `
  select p.id as persona_id, p.nombre, p.nombre_pila, p.primer_apellido, p.segundo_apellido,
         array_agg(pr.rol) as roles,
         u.id as usuario_id, u.email, u.username,
         u.password_hash is not null as tiene_contrasena,
         u.google_id is not null as tiene_google,
         p.telefono, p.email as email_contacto, p.direccion
    from personas p
    join persona_roles pr on pr.persona_id = p.id
    left join usuarios u on u.persona_id = p.id`

const ORDEN_ROL = new Map<Rol, number>(Object.keys(NOMBRE_ROL).map((rol, i) => [rol as Rol, i]))

/** Roles en el orden de `NOMBRE_ROL` (admin primero, deportista al final). */
export function ordenarRoles(roles: readonly Rol[]): Rol[] {
  return [...roles].sort((a, b) => (ORDEN_ROL.get(a) ?? 0) - (ORDEN_ROL.get(b) ?? 0))
}

export function aPersonaCuenta(f: FilaPersonaCuenta, conEmailDeRecuperacion: Set<string>): PersonaCuenta {
  const roles = ordenarRoles(f.roles)
  return {
    personaId: f.persona_id,
    nombre: f.nombre,
    nombrePila: f.nombre_pila,
    primerApellido: f.primer_apellido,
    segundoApellido: f.segundo_apellido,
    roles: roles.map((rol) => NOMBRE_ROL[rol]),
    tieneCuenta: f.usuario_id !== null,
    email: f.email,
    username: f.username,
    tieneContrasena: f.tiene_contrasena,
    tieneGoogle: f.tiene_google,
    tieneEmailRecuperacion: conEmailDeRecuperacion.has(f.persona_id),
    // Sin cuenta no entra en la app: ningún privilegio, tenga el rol que tenga.
    privilegios: privilegiosDe(f.usuario_id ? roles : []),
    telefono: f.telefono,
    emailContacto: f.email_contacto,
    direccion: f.direccion,
  }
}

/**
 * La cuenta de la sesión para "Mi cuenta" (feature #723), sea cual sea su
 * rol. El destino del enlace de recuperación se consulta como sistema (como
 * hace `enviarEnlaceRecuperacion`): el de un menor es el de sus tutores, que
 * la RLS no le deja leer, y solo se pregunta por la propia persona.
 */
export async function obtenerCuentaPropia(usuarioId: string): Promise<CuentaPropia> {
  const fila = await conTransaccion(async (client) => {
    const { rows } = await client.query<FilaPersonaCuenta>(`${SELECT_PERSONA_CUENTA} where u.id = $1 group by p.id, u.id`, [usuarioId])
    return rows[0] ?? null
  }, usuarioId)
  if (!fila) throw new Error('Mi cuenta: la cuenta de la sesión no existe')

  const conEmail = await conTransaccionSistema((client) => personasConEmailDeRecuperacion(client, [fila.persona_id]))
  return { ...aPersonaCuenta(fila, conEmail), emailPendiente: await emailPendienteDeConfirmar(usuarioId) }
}

/** Lo que pinta el avatar de la cabecera (`MenuUsuario`, feature #723). */
export type UsuarioCabecera = {
  nombre: string
  iniciales: string
  /** El rol principal (el primero según `NOMBRE_ROL`); vacío sin roles. */
  rol: string
  /** "Mi cuenta" del área en la que está: `/admin/cuenta`, `/entrenador/cuenta`… */
  hrefCuenta: string
  /**
   * Bugfix #802: Server Action de "Cerrar sesión", pasada por prop para que
   * `MenuUsuario` no la importe (rompería la exportación estática de la web
   * pública, que importa `AppHeader`).
   */
  cerrarSesion: () => Promise<void>
}

export function usuarioCabecera(identidad: IdentidadUsuario, hrefCuenta: string): UsuarioCabecera {
  const [principal] = ordenarRoles(identidad.roles)
  return {
    nombre: identidad.nombre,
    iniciales: inicialesDe(identidad.nombrePila, identidad.primerApellido),
    rol: principal ? NOMBRE_ROL[principal] : '',
    hrefCuenta,
    cerrarSesion,
  }
}

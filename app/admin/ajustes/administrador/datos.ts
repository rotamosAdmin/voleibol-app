import { conTransaccion } from '@/lib/db/conTransaccion'
import type { Rol } from '@/lib/auth/roles'
import { NOMBRE_ROL, ROLES_EQUIPO_ADMINISTRACION, privilegiosDe } from '@/lib/auth/privilegios'
import { personasConEmailDeRecuperacion } from '@/lib/auth/recuperacion'
import { emailPendienteDeConfirmar } from '@/lib/auth/tokens'

/** Una persona del resumen de Ajustes › Administrador (feature #675). Nunca lleva contraseñas, hashes ni tokens. */
export type PersonaAdministracion = {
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

export type DatosAjustesAdministrador = {
  propia: PersonaAdministracion & { emailPendiente: string | null }
  equipo: PersonaAdministracion[]
}

type Fila = {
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

const ORDEN_ROL = new Map<Rol, number>(Object.keys(NOMBRE_ROL).map((rol, i) => [rol as Rol, i]))

/**
 * La persona de la sesión y el resto del equipo de administración (personas
 * de alta con algún rol de `ROLES_EQUIPO_ADMINISTRACION`), con los métodos
 * de acceso reales de cada cuenta (`password_hash`/`google_id`, solo si
 * existen) y sus privilegios según `PERMISOS_POR_ROL`.
 */
export async function obtenerDatosAjustesAdministrador(usuarioId: string): Promise<DatosAjustesAdministrador> {
  const { filas, conEmail } = await conTransaccion(async (client) => {
    const { rows } = await client.query<Fila>(
      `select p.id as persona_id, p.nombre, p.nombre_pila, p.primer_apellido, p.segundo_apellido,
              array_agg(pr.rol) as roles,
              u.id as usuario_id, u.email, u.username,
              u.password_hash is not null as tiene_contrasena,
              u.google_id is not null as tiene_google,
              p.telefono, p.email as email_contacto, p.direccion
         from personas p
         join persona_roles pr on pr.persona_id = p.id
         left join usuarios u on u.persona_id = p.id
        where p.fecha_baja is null
          and (u.id = $1 or exists (
                select 1 from persona_roles r where r.persona_id = p.id and r.rol = any($2::text[])))
        group by p.id, u.id
        order by p.nombre`,
      [usuarioId, ROLES_EQUIPO_ADMINISTRACION]
    )
    const conEmail = await personasConEmailDeRecuperacion(
      client,
      rows.filter((f) => f.usuario_id).map((f) => f.persona_id)
    )
    return { filas: rows, conEmail }
  }, usuarioId)

  const aPersona = (f: Fila): PersonaAdministracion => {
    const roles = [...f.roles].sort((a, b) => (ORDEN_ROL.get(a) ?? 0) - (ORDEN_ROL.get(b) ?? 0))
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
      tieneEmailRecuperacion: conEmail.has(f.persona_id),
      // Sin cuenta no entra en la app: ningún privilegio, tenga el rol que tenga.
      privilegios: privilegiosDe(f.usuario_id ? roles : []),
      telefono: f.telefono,
      emailContacto: f.email_contacto,
      direccion: f.direccion,
    }
  }

  const filaPropia = filas.find((f) => f.usuario_id === usuarioId)
  if (!filaPropia) throw new Error('Ajustes › Administrador: la cuenta de la sesión no existe')

  return {
    propia: { ...aPersona(filaPropia), emailPendiente: await emailPendienteDeConfirmar(usuarioId) },
    equipo: filas.filter((f) => f !== filaPropia).map(aPersona),
  }
}

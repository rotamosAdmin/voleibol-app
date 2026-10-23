import { obtenerResponsableTratamiento } from '@/lib/club'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { ROLES_EQUIPO_ADMINISTRACION } from '@/lib/auth/privilegios'
import { personasConEmailDeRecuperacion } from '@/lib/auth/recuperacion'
import { obtenerUsoAlmacenamiento, type UsoAlmacenamiento } from '@/lib/compliance/usoAlmacenamiento'
import {
  SELECT_PERSONA_CUENTA,
  aPersonaCuenta,
  obtenerCuentaPropia,
  type CuentaPropia,
  type FilaPersonaCuenta,
  type PersonaCuenta,
} from '@/lib/cuentaPropia'

/** Una persona del resumen de Ajustes › Administrador (feature #675). Nunca lleva contraseñas, hashes ni tokens. */
export type PersonaAdministracion = PersonaCuenta

export type DatosAjustesAdministrador = {
  propia: CuentaPropia
  equipo: PersonaAdministracion[]
  /** Contacto de protección de datos del club (feature #879); `null` si aún no se ha configurado. */
  emailProteccionDatos: string | null
  /** Lo que ocupan la base y los archivos del club (techdebt #914). */
  uso: UsoAlmacenamiento
}

/**
 * La persona de la sesión (la misma cuenta que "Mi cuenta", feature #723) y
 * el resto del equipo de administración (personas de alta con algún rol de
 * `ROLES_EQUIPO_ADMINISTRACION`), con los métodos de acceso reales de cada
 * cuenta y sus privilegios según `PERMISOS_POR_ROL`, y el uso del
 * almacenamiento, en la misma transacción.
 */
export async function obtenerDatosAjustesAdministrador(usuarioId: string): Promise<DatosAjustesAdministrador> {
  const { filas, conEmail, uso } = await conTransaccion(async (client) => {
    const { rows } = await client.query<FilaPersonaCuenta>(
      `${SELECT_PERSONA_CUENTA}
        where p.fecha_baja is null
          and (u.id is distinct from $1)
          and exists (select 1 from persona_roles r where r.persona_id = p.id and r.rol = any($2::text[]))
        group by p.id, u.id
        order by p.nombre`,
      [usuarioId, ROLES_EQUIPO_ADMINISTRACION]
    )
    const conEmail = await personasConEmailDeRecuperacion(
      client,
      rows.filter((f) => f.usuario_id).map((f) => f.persona_id)
    )
    return { filas: rows, conEmail, uso: await obtenerUsoAlmacenamiento(client) }
  }, usuarioId)

  const { emailProteccionDatos } = await obtenerResponsableTratamiento()
  return {
    propia: await obtenerCuentaPropia(usuarioId),
    equipo: filas.map((f) => aPersonaCuenta(f, conEmail)),
    emailProteccionDatos,
    uso,
  }
}

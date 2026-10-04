import { conTransaccion } from '@/lib/db/conTransaccion'

// Catálogo de roles asignables a una persona (issue #247). `tesorero` está
// catalogado pero sin login ni pantalla propia todavía (decisión de la Fase
// 0, issue #242); `director_tecnico` (feature #603) y `responsable_material`
// (feature #604) entran en /admin con sus permisos.
// `secretaria` (feature #581): gestiona Admin › Personas. Qué puede hacer
// cada rol se decide en lib/auth/permisos.ts, no aquí.
export type Rol =
  | 'admin'
  | 'secretaria'
  | 'director_tecnico'
  | 'tesorero'
  | 'responsable_material'
  | 'entrenador'
  | 'tutor'
  | 'deportista'

export type IdentidadUsuario = {
  usuarioId: string
  personaId: string
  nombre: string
  email: string | null
  username: string | null
  roles: Rol[]
}

// Punto único de lectura de identidad + roles de la persona autenticada —
// sustituye a las queries `select rol from perfiles where id = $1` que antes
// repetían app/page.tsx, app/admin/layout.tsx y app/entrenador/layout.tsx
// cada una por su cuenta. Una persona puede acumular varios roles (una fila
// de persona_roles por cada uno); si no tiene ninguno, `roles` queda vacío.
export async function obtenerIdentidad(usuarioId: string): Promise<IdentidadUsuario | null> {
  return conTransaccion(async (client) => {
    const { rows } = await client.query<{
      persona_id: string
      nombre: string
      email: string | null
      username: string | null
      rol: Rol | null
    }>(
      `select p.id as persona_id, p.nombre, u.email, u.username, pr.rol
         from usuarios u
         join personas p on p.id = u.persona_id
         left join persona_roles pr on pr.persona_id = p.id
        where u.id = $1`,
      [usuarioId]
    )
    if (rows.length === 0) return null

    const { persona_id: personaId, nombre, email, username } = rows[0]
    const roles = rows.map((fila) => fila.rol).filter((rol): rol is Rol => rol !== null)

    return { usuarioId, personaId, nombre, email, username, roles }
  }, usuarioId)
}

export function tieneRol(identidad: IdentidadUsuario | null, rol: Rol): boolean {
  return identidad?.roles.includes(rol) ?? false
}

import { NextResponse } from 'next/server'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarInvitacion } from '@/lib/auth/invitacion'

const ERROR_DUPLICADO = 'Ya existe una persona con ese nombre o email. Usa otros distintos.'
const ROLES_VALIDOS = ['admin', 'entrenador'] as const
type Rol = (typeof ROLES_VALIDOS)[number]

export async function POST(peticion: Request) {
  // 1. Comprobar que quien llama está autenticado
  const usuarioId = await obtenerUsuarioActual()

  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  // 2. Leer los datos de la nueva persona. `rol` es opcional (por defecto
  //    'entrenador', igual que la columna en BD) — permite invitar también
  //    a otro administrador desde el mismo formulario, sin duplicar la ruta.
  const { nombre, email, rol } = await peticion.json()

  if (!nombre?.trim() || !email?.trim()) {
    return NextResponse.json({ error: 'Nombre y email son obligatorios' }, { status: 400 })
  }

  const rolTrim: Rol = rol === undefined ? 'entrenador' : rol
  if (!ROLES_VALIDOS.includes(rolTrim)) {
    return NextResponse.json({ error: 'Rol no válido' }, { status: 400 })
  }

  const nombreTrim = nombre.trim()
  const emailTrim = email.trim()

  // 3-4. En la misma transacción: comprobar que quien llama es admin y crear
  //    el perfil (con el rol pedido, sin password_hash todavía); luego
  //    enviar la invitación. Todo dentro de un único try/catch — un
  //    fallo sin capturar aquí (BD o envío del email) llegaba a la consola
  //    del navegador como una respuesta vacía ("Unexpected end of JSON
  //    input") en vez de un error legible (issue #180, detectado en prueba
  //    manual tras el despliegue).
  try {
    // Comprobamos nombre y email duplicados a mano para dar un mensaje
    // claro en vez del error genérico de los índices únicos de la BD
    // (personas_nombre_unico / usuarios_email_unico — issue #180) si dos
    // invitaciones chocaran. Persona (nombre) y usuario (email/credenciales)
    // se crean juntos aquí porque esta ruta siempre da de alta a alguien con
    // login (admin/entrenador, issue #247) — invitar a una persona sin
    // usuario (familia/jugador) no pasa por aquí.
    const resultado = await conTransaccion(async (client) => {
      const { rows: filasAdmin } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      const esAdmin = !!filasAdmin[0]?.es_admin
      if (!esAdmin) return { esAdmin, error: null, nuevoUsuarioId: null }

      const { rows: existentes } = await client.query(
        `select 1 from personas where nombre ilike $1
         union all
         select 1 from usuarios where email ilike $2
         limit 1`,
        [nombreTrim, emailTrim]
      )
      if (existentes.length > 0) {
        return { esAdmin, error: ERROR_DUPLICADO, nuevoUsuarioId: null }
      }

      const { rows: personaRows } = await client.query<{ id: string }>(
        'insert into personas (nombre, club_id) values ($1, club_unico_id()) returning id',
        [nombreTrim]
      )
      const personaId = personaRows[0].id

      const { rows: usuarioRows } = await client.query<{ id: string }>(
        'insert into usuarios (persona_id, email) values ($1, $2) returning id',
        [personaId, emailTrim]
      )

      await client.query(
        'insert into persona_roles (persona_id, rol, club_id) values ($1, $2, club_unico_id())',
        [personaId, rolTrim]
      )

      return { esAdmin, error: null, nuevoUsuarioId: usuarioRows[0].id }
    }, usuarioId)

    if (!resultado.esAdmin) {
      return NextResponse.json({ error: 'Solo un administrador puede invitar' }, { status: 403 })
    }

    if (resultado.error || !resultado.nuevoUsuarioId) {
      return NextResponse.json({ error: resultado.error ?? 'No se ha podido invitar' }, { status: 400 })
    }

    await enviarInvitacion(resultado.nuevoUsuarioId, emailTrim, nombreTrim, rolTrim)

    return NextResponse.json({ ok: true })
  } catch (error) {
    const pgError = error as { code?: string }
    if (pgError.code === '23505') {
      return NextResponse.json({ error: ERROR_DUPLICADO }, { status: 400 })
    }

    console.error('Error al invitar:', error)
    return NextResponse.json(
      { error: 'No se ha podido invitar: ' + (error as Error).message },
      { status: 500 }
    )
  }
}

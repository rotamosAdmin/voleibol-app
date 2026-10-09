import { NextResponse } from 'next/server'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, ROLES_DE_ADMINISTRACION } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarInvitacion } from '@/lib/auth/invitacion'
import {
  crearUsuarioConMetodo,
  validarMetodoAutenticacion,
  type MetodoAutenticacion,
} from '@/lib/auth/altaUsuario'

const ERROR_DUPLICADO = 'Ya existe una persona con ese nombre, email o nombre de usuario. Usa otros distintos.'
// `secretaria` desde la feature #581; `director_tecnico`, desde la #603;
// `responsable_material`, desde la #604. Dar de alta un rol de
// Administración (admin, secretaria, director técnico, responsable de material)
// exige `gestionarAdministradores`; un entrenador, `gestionarPersonas`.
const ROLES_VALIDOS = ['admin', 'secretaria', 'director_tecnico', 'responsable_material', 'entrenador'] as const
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
  //    `metodo` (issue #502) decide si se crea con email (invitación,
  //    comportamiento existente), con usuario/contraseña (sin invitación,
  //    contraseña temporal aleatoria forzada a cambiar — feature #647) o ambos.
  const { nombre, email, username, rol, metodo } = await peticion.json()

  if (!nombre?.trim()) {
    return NextResponse.json({ error: 'El nombre es obligatorio' }, { status: 400 })
  }

  const rolTrim: Rol = rol === undefined ? 'entrenador' : rol
  if (!ROLES_VALIDOS.includes(rolTrim)) {
    return NextResponse.json({ error: 'Rol no válido' }, { status: 400 })
  }

  const metodoTrim: MetodoAutenticacion = metodo ?? 'email'
  const { error: errorMetodo, emailTrim, usernameTrim } = validarMetodoAutenticacion(metodoTrim, email, username)
  if (errorMetodo) {
    return NextResponse.json({ error: errorMetodo }, { status: 400 })
  }

  const nombreTrim = nombre.trim()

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
    // usuario (familia/deportista) no pasa por aquí.
    const resultado = await conTransaccion(async (client) => {
      const esAdmin = await comprobarPermiso(
        client,
        ROLES_DE_ADMINISTRACION.includes(rolTrim) ? 'gestionarAdministradores' : 'gestionarPersonas'
      )
      const sinCambios = { nuevoUsuarioId: null, requiereInvitacion: false, contrasenaTemporal: null }
      if (!esAdmin) return { esAdmin, error: null, ...sinCambios }

      const { rows: existentes } = await client.query(
        `select 1 from personas where lower(nombre) = lower($1)
         union all
         select 1 from usuarios where $2::text is not null and lower(email) = lower($2)
         union all
         select 1 from usuarios where $3::text is not null and lower(username) = lower($3)
         limit 1`,
        [nombreTrim, emailTrim, usernameTrim]
      )
      if (existentes.length > 0) {
        return { esAdmin, error: ERROR_DUPLICADO, ...sinCambios }
      }

      const { rows: personaRows } = await client.query<{ id: string }>(
        'insert into personas (nombre, club_id) values ($1, club_unico_id()) returning id',
        [nombreTrim]
      )
      const personaId = personaRows[0].id

      const { id: nuevoUsuarioId, requiereInvitacion, contrasenaTemporal } = await crearUsuarioConMetodo(
        client,
        personaId,
        emailTrim,
        usernameTrim
      )

      await client.query(
        'insert into persona_roles (persona_id, rol, club_id) values ($1, $2, club_unico_id())',
        [personaId, rolTrim]
      )

      return { esAdmin, error: null, nuevoUsuarioId, requiereInvitacion, contrasenaTemporal }
    }, usuarioId)

    if (!resultado.esAdmin) {
      return NextResponse.json({ error: 'No tienes permiso para invitar' }, { status: 403 })
    }

    if (resultado.error || !resultado.nuevoUsuarioId) {
      return NextResponse.json({ error: resultado.error ?? 'No se ha podido invitar' }, { status: 400 })
    }

    if (resultado.requiereInvitacion) {
      await enviarInvitacion(resultado.nuevoUsuarioId, emailTrim!, nombreTrim, rolTrim)
    }

    // Sin email, la contraseña temporal (feature #647) solo viaja en esta
    // respuesta: el formulario la muestra una vez y no se guarda en claro.
    return NextResponse.json({ ok: true, contrasenaTemporal: resultado.contrasenaTemporal })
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

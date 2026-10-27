import { NextResponse } from 'next/server'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, ROLES_DE_ADMINISTRACION } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarInvitacion } from '@/lib/auth/invitacion'
import { crearUsuario, existeCuentaConEmail, insertarPersona } from '@/lib/auth/altaUsuario'
import { validarEmailOpcional } from '@/lib/validacionEmail'
import { nombreCompleto, validarNombrePersona } from '@/lib/personas/nombrePersona'
import { datosSeguros } from '@/lib/actions/erroresBD'

const ERROR_DUPLICADO = 'Ya existe una cuenta con ese email. Usa otro distinto.'
// `secretaria` desde la feature #581; `director_tecnico`, desde la #603;
// `responsable_material`, desde la #604; `arbitro`, desde la #831 (no entra
// en Administración: lo da de alta quien tiene `gestionarPersonas`). Dar de alta un rol de
// Administración (admin, secretaria, director técnico, responsable de material)
// exige `gestionarAdministradores`; un entrenador, `gestionarPersonas`.
const ROLES_VALIDOS = ['admin', 'secretaria', 'director_tecnico', 'responsable_material', 'arbitro', 'entrenador'] as const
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
  //    Nombre y apellidos por separado y usuario nominal calculado por la
  //    base de datos (feature #144). El email es opcional: con él, invitación
  //    (comportamiento existente); sin él, contraseña temporal aleatoria
  //    forzada a cambiar (feature #647).
  const { nombre, primerApellido, segundoApellido, email, rol } = await peticion.json()

  const validacionNombre = validarNombrePersona({ nombre, primerApellido, segundoApellido })
  if (validacionNombre.error !== null) {
    return NextResponse.json({ error: validacionNombre.error }, { status: 400 })
  }

  const rolTrim: Rol = rol === undefined ? 'entrenador' : rol
  if (!ROLES_VALIDOS.includes(rolTrim)) {
    return NextResponse.json({ error: 'Rol no válido' }, { status: 400 })
  }

  const validacionEmail = validarEmailOpcional(email)
  if (!validacionEmail.ok) {
    return NextResponse.json({ error: validacionEmail.error }, { status: 400 })
  }
  const emailTrim = validacionEmail.email
  const nombreTrim = nombreCompleto(validacionNombre.nombre)

  // 3-4. En la misma transacción: comprobar que quien llama es admin y crear
  //    el perfil (con el rol pedido, sin password_hash todavía); luego
  //    enviar la invitación. Todo dentro de un único try/catch — un
  //    fallo sin capturar aquí (BD o envío del email) llegaba a la consola
  //    del navegador como una respuesta vacía ("Unexpected end of JSON
  //    input") en vez de un error legible (issue #180, detectado en prueba
  //    manual tras el despliegue).
  try {
    // Comprobamos el email duplicado a mano para dar un mensaje claro en vez
    // del error genérico del índice único de la BD (usuarios_email_unico —
    // issue #180; el nombre ya puede repetirse desde la feature #144).
    // Persona (nombre) y usuario (email/credenciales)
    // se crean juntos aquí porque esta ruta siempre da de alta a alguien con
    // login (admin/entrenador, issue #247) — invitar a una persona sin
    // usuario (familia/deportista) no pasa por aquí.
    const resultado = await conTransaccion(async (client) => {
      const esAdmin = await comprobarPermiso(
        client,
        ROLES_DE_ADMINISTRACION.includes(rolTrim) ? 'gestionarAdministradores' : 'gestionarPersonas'
      )
      const sinCambios = { nuevoUsuarioId: null, username: null, requiereInvitacion: false, contrasenaTemporal: null }
      if (!esAdmin) return { esAdmin, error: null, ...sinCambios }

      if (await existeCuentaConEmail(client, emailTrim)) {
        return { esAdmin, error: ERROR_DUPLICADO, ...sinCambios }
      }

      const personaId = await insertarPersona(client, validacionNombre.nombre)

      const { id: nuevoUsuarioId, username, requiereInvitacion, contrasenaTemporal } = await crearUsuario(
        client,
        personaId,
        emailTrim
      )

      await client.query(
        'insert into persona_roles (persona_id, rol, club_id) values ($1, $2, club_unico_id())',
        [personaId, rolTrim]
      )

      return { esAdmin, error: null, nuevoUsuarioId, username, requiereInvitacion, contrasenaTemporal }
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
    return NextResponse.json({ ok: true, username: resultado.username, contrasenaTemporal: resultado.contrasenaTemporal })
  } catch (error) {
    const pgError = error as { code?: string }
    if (pgError.code === '23505') {
      return NextResponse.json({ error: ERROR_DUPLICADO }, { status: 400 })
    }

    console.error('Error al invitar:', datosSeguros(error))
    return NextResponse.json(
      { error: 'No se ha podido invitar. Inténtalo de nuevo.' },
      { status: 500 }
    )
  }
}

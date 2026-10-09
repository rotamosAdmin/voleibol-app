import { NextResponse } from 'next/server'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarInvitacion } from '@/lib/auth/invitacion'
import {
  crearUsuarioConMetodo,
  validarMetodoAutenticacion,
  type MetodoAutenticacion,
} from '@/lib/auth/altaUsuario'
import { puedeTenerCuentaPropia } from '@/lib/fechaNacimiento'
import {
  ERROR_DUPLICADO,
  ERROR_MENOR_DE_14,
  existeCuentaConCredenciales,
  insertarDeportista,
  validarAltaDeportista,
  type AltaDeportistaValidada,
} from '@/lib/deportista/altaDeportista'

const ERROR_PERSONA_INVALIDA = 'El deportista ya no existe.'
const ERROR_YA_TIENE_CUENTA = 'Este deportista ya tiene cuenta.'

type Resultado = {
  esAdmin: boolean
  error: string | null
  personaId: string | null
  nombrePersona: string | null
  nuevoUsuarioId: string | null
  requiereInvitacion: boolean
  contrasenaTemporal: string | null
}

// Alta de deportista (issue #250, Fase 1 del análisis #239) — mismo patrón
// que POST /api/entrenadores (persona + usuario + persona_roles +
// enviarInvitacion), en ruta propia porque esa ruta da de alta
// explícitamente admin/entrenador, no deportista/familia (ver su propio
// comentario). Alimenta la lista de "deportistas disponibles" que
// app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts ya usa desde la #249.
// `metodo`/`username` (issue #502): igual que en /api/entrenadores.
//
// Feature #579 (art. 7 LOPDGDD): la fecha de nacimiento se escribe como
// "2012" o "01/07/2012" y la cuenta es opcional (`crearCuenta`); un menor
// de 14 no puede tenerla. Con `personaId` no se crea persona: se le crea la
// cuenta a un deportista ya existente que no la tenía (al cumplir 14).
//
// Feature #622: la fecha pasa a ser opcional; sin ella, `mayorDe14SinFecha`
// declara que ya ha cumplido 14 (lo único que hace falta para la cuenta).
// Con fecha se ignora: manda la fecha.
//
// Feature #637: la validación y la inserción de un deportista nuevo viven en
// lib/deportista/altaDeportista.ts, compartidas con la importación por CSV
// (POST /api/importar-deportistas).
export async function POST(peticion: Request) {
  const usuarioId = await obtenerUsuarioActual()

  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { nombre, fechaNacimiento, mayorDe14SinFecha, crearCuenta, email, username, metodo, personaId } = await peticion.json()
  const creaPersona = !personaId
  const conCuenta = !creaPersona || crearCuenta === true

  let alta: AltaDeportistaValidada | null = null
  let emailTrim: string | null
  let usernameTrim: string | null
  if (creaPersona) {
    const validacion = validarAltaDeportista({ nombre, fechaNacimiento, mayorDe14SinFecha, crearCuenta, email, username, metodo })
    if (validacion.error !== null) {
      return NextResponse.json({ error: validacion.error }, { status: 400 })
    }
    alta = validacion.datos
    emailTrim = alta.emailTrim
    usernameTrim = alta.usernameTrim
  } else {
    const metodoTrim: MetodoAutenticacion = metodo ?? 'email'
    const validacion = validarMetodoAutenticacion(metodoTrim, email, username)
    if (validacion.error) {
      return NextResponse.json({ error: validacion.error }, { status: 400 })
    }
    emailTrim = validacion.emailTrim
    usernameTrim = validacion.usernameTrim
  }

  try {
    const resultado = await conTransaccion<Resultado>(async (client) => {
      const sinCambios = { personaId: null, nombrePersona: null, nuevoUsuarioId: null, requiereInvitacion: false, contrasenaTemporal: null }
      const esAdmin = await comprobarPermiso(client, 'gestionarPersonas')
      if (!esAdmin) return { esAdmin, error: null, ...sinCambios }

      if (alta) {
        const insertado = await insertarDeportista(client, alta)
        if (insertado.error !== null) return { esAdmin, error: insertado.error, ...sinCambios }
        return {
          esAdmin,
          error: null,
          personaId: insertado.personaId,
          nombrePersona: alta.nombre,
          nuevoUsuarioId: insertado.nuevoUsuarioId,
          requiereInvitacion: insertado.requiereInvitacion,
          contrasenaTemporal: insertado.contrasenaTemporal,
        }
      }

      const { rows } = await client.query<{
        nombre: string
        fecha_nacimiento: string | null
        mayor_de_14_sin_fecha: boolean
        tiene_cuenta: boolean
      }>(
        `select p.nombre, p.fecha_nacimiento, p.mayor_de_14_sin_fecha,
                exists (select 1 from usuarios u where u.persona_id = p.id) as tiene_cuenta
           from personas p
           join persona_roles pr on pr.persona_id = p.id and pr.rol = 'deportista'
          where p.id = $1`,
        [personaId]
      )
      const persona = rows[0]
      if (!persona) return { esAdmin, error: ERROR_PERSONA_INVALIDA, ...sinCambios }
      if (persona.tiene_cuenta) return { esAdmin, error: ERROR_YA_TIENE_CUENTA, ...sinCambios }
      if (!puedeTenerCuentaPropia(persona.fecha_nacimiento, persona.mayor_de_14_sin_fecha)) return { esAdmin, error: ERROR_MENOR_DE_14, ...sinCambios }
      if (await existeCuentaConCredenciales(client, emailTrim, usernameTrim)) {
        return { esAdmin, error: ERROR_DUPLICADO, ...sinCambios }
      }

      const { id: nuevoUsuarioId, requiereInvitacion, contrasenaTemporal } = await crearUsuarioConMetodo(
        client,
        personaId,
        emailTrim,
        usernameTrim
      )

      return { esAdmin, error: null, personaId, nombrePersona: persona.nombre, nuevoUsuarioId, requiereInvitacion, contrasenaTemporal }
    }, usuarioId)

    if (!resultado.esAdmin) {
      return NextResponse.json({ error: 'No tienes permiso para dar de alta deportistas' }, { status: 403 })
    }

    if (resultado.error || !resultado.personaId) {
      return NextResponse.json({ error: resultado.error ?? 'No se ha podido dar de alta' }, { status: 400 })
    }

    if (resultado.requiereInvitacion && resultado.nuevoUsuarioId) {
      await enviarInvitacion(resultado.nuevoUsuarioId, emailTrim!, resultado.nombrePersona!, 'deportista')
    }

    // Sin email, la contraseña temporal (feature #647) solo viaja en esta respuesta.
    return NextResponse.json({
      ok: true,
      personaId: resultado.personaId,
      conCuenta,
      contrasenaTemporal: resultado.contrasenaTemporal,
    })
  } catch (error) {
    const pgError = error as { code?: string }
    if (pgError.code === '23505') {
      return NextResponse.json({ error: ERROR_DUPLICADO }, { status: 400 })
    }

    console.error('Error al dar de alta deportista:', error)
    return NextResponse.json(
      { error: 'No se ha podido dar de alta: ' + (error as Error).message },
      { status: 500 }
    )
  }
}

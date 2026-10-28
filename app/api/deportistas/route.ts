import { NextResponse } from 'next/server'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarInvitacion } from '@/lib/auth/invitacion'
import { crearUsuario, existeCuentaConEmail } from '@/lib/auth/altaUsuario'
import { validarEmailOpcional } from '@/lib/validacionEmail'
import { nombreCompleto } from '@/lib/personas/nombrePersona'
import { puedeTenerCuentaPropia } from '@/lib/fechaNacimiento'
import { buscarPersonasNombreParecido, type PersonaNombreParecido } from '@/lib/personas/posiblesDuplicados'
import {
  ERROR_DUPLICADO,
  ERROR_MENOR_DE_14,
  insertarDeportista,
  validarAltaDeportista,
  type AltaDeportistaValidada,
} from '@/lib/deportista/altaDeportista'
import { obtenerZonaClub, zonaClubDe } from '@/lib/club'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { datosSeguros } from '@/lib/actions/erroresBD'

const ERROR_PERSONA_INVALIDA = 'El deportista ya no existe.'
const ERROR_YA_TIENE_CUENTA = 'Este deportista ya tiene cuenta.'
const ERROR_PERSONA_EXISTENTE_INVALIDA = 'La persona ya no existe.'
const ERROR_YA_ES_DEPORTISTA = 'Esta persona ya es deportista.'

type Resultado = {
  esAdmin: boolean
  error: string | null
  personaId: string | null
  nombrePersona: string | null
  nuevoUsuarioId: string | null
  username: string | null
  requiereInvitacion: boolean
  contrasenaTemporal: string | null
  posiblesDuplicados?: PersonaNombreParecido[]
}

// Alta de deportista (issue #250, Fase 1 del análisis #239) — mismo patrón
// que POST /api/entrenadores (persona + usuario + persona_roles +
// enviarInvitacion), en ruta propia porque esa ruta da de alta
// explícitamente admin/entrenador, no deportista/familia (ver su propio
// comentario). Alimenta la lista de "deportistas disponibles" que
// app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts ya usa desde la #249.
// Email opcional y usuario nominal (feature #144): igual que en /api/entrenadores.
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
//
// Bugfix #668: si ya hay una persona con el nombre y apellidos iguales o
// casi iguales (de cualquier rol; a 2 letras o menos, por las erratas), el
// alta responde 409 con `posiblesDuplicados` en vez de crear otra; quien da de alta elige entre `personaExistenteId` (es la
// misma: se le añade el rol `deportista`, sin segunda persona ni cuenta) y
// `confirmarHomonimo` (es otra: se crea igualmente).
export async function POST(peticion: Request) {
  const usuarioId = await obtenerUsuarioActual()

  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const {
    nombre,
    primerApellido,
    segundoApellido,
    fechaNacimiento,
    mayorDe14SinFecha,
    crearCuenta,
    email,
    personaId,
    personaExistenteId,
    confirmarHomonimo,
  } = await peticion.json()
  if (personaExistenteId) return añadirRolDeportista(usuarioId, personaExistenteId)
  const hoy = fechaHoyEnZonaClub(await obtenerZonaClub()).fechaISO
  const creaPersona = !personaId
  const conCuenta = !creaPersona || crearCuenta === true

  let alta: AltaDeportistaValidada | null = null
  let emailTrim: string | null
  if (creaPersona) {
    const validacion = validarAltaDeportista({ nombre, primerApellido, segundoApellido, fechaNacimiento, mayorDe14SinFecha, crearCuenta, email }, hoy)
    if (validacion.error !== null) {
      return NextResponse.json({ error: validacion.error }, { status: 400 })
    }
    alta = validacion.datos
    emailTrim = alta.emailTrim
  } else {
    const validacionEmail = validarEmailOpcional(email)
    if (!validacionEmail.ok) return NextResponse.json({ error: validacionEmail.error }, { status: 400 })
    emailTrim = validacionEmail.email
  }

  try {
    const resultado = await conTransaccion<Resultado>(async (client) => {
      const sinCambios = {
        personaId: null,
        nombrePersona: null,
        nuevoUsuarioId: null,
        username: null,
        requiereInvitacion: false,
        contrasenaTemporal: null,
      }
      const esAdmin = await comprobarPermiso(client, 'gestionarPersonas')
      if (!esAdmin) return { esAdmin, error: null, ...sinCambios }

      if (alta) {
        if (confirmarHomonimo !== true) {
          const posiblesDuplicados = await buscarPersonasNombreParecido(client, alta.nombre)
          if (posiblesDuplicados.length > 0) return { esAdmin, error: null, ...sinCambios, posiblesDuplicados }
        }
        const insertado = await insertarDeportista(client, alta)
        if (insertado.error !== null) return { esAdmin, error: insertado.error, ...sinCambios }
        return {
          esAdmin,
          error: null,
          personaId: insertado.personaId,
          nombrePersona: nombreCompleto(alta.nombre),
          nuevoUsuarioId: insertado.nuevoUsuarioId,
          username: insertado.username,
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
           from personas_completas p
           join persona_roles pr on pr.persona_id = p.id and pr.rol = 'deportista'
          where p.id = $1`,
        [personaId]
      )
      const persona = rows[0]
      if (!persona) return { esAdmin, error: ERROR_PERSONA_INVALIDA, ...sinCambios }
      if (persona.tiene_cuenta) return { esAdmin, error: ERROR_YA_TIENE_CUENTA, ...sinCambios }
      if (!puedeTenerCuentaPropia(persona.fecha_nacimiento, persona.mayor_de_14_sin_fecha, fechaHoyEnZonaClub(await zonaClubDe(client)).fechaISO)) return { esAdmin, error: ERROR_MENOR_DE_14, ...sinCambios }
      if (await existeCuentaConEmail(client, emailTrim)) {
        return { esAdmin, error: ERROR_DUPLICADO, ...sinCambios }
      }

      const { id: nuevoUsuarioId, username, requiereInvitacion, contrasenaTemporal } = await crearUsuario(client, personaId, emailTrim)

      return {
        esAdmin,
        error: null,
        personaId,
        nombrePersona: persona.nombre,
        nuevoUsuarioId,
        username,
        requiereInvitacion,
        contrasenaTemporal,
      }
    }, usuarioId)

    if (!resultado.esAdmin) {
      return NextResponse.json({ error: 'No tienes permiso para dar de alta deportistas' }, { status: 403 })
    }

    if (resultado.posiblesDuplicados) {
      return NextResponse.json(
        { error: 'Ya existe una persona con un nombre igual o muy parecido.', posiblesDuplicados: resultado.posiblesDuplicados },
        { status: 409 }
      )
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
      username: resultado.username,
      contrasenaTemporal: resultado.contrasenaTemporal,
    })
  } catch (error) {
    const pgError = error as { code?: string }
    if (pgError.code === '23505') {
      return NextResponse.json({ error: ERROR_DUPLICADO }, { status: 400 })
    }

    console.error('Error al dar de alta deportista:', datosSeguros(error))
    return NextResponse.json(
      { error: 'No se ha podido dar de alta. Inténtalo de nuevo.' },
      { status: 500 }
    )
  }
}

/** Bugfix #668: hace deportista a una persona que ya existe con otro rol, sin crear otra. */
async function añadirRolDeportista(usuarioId: string, personaId: string) {
  const resultado = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarPersonas'))) return { esAdmin: false, error: null }

    const { rows } = await client.query<{ es_deportista: boolean }>(
      `select exists (select 1 from persona_roles pr where pr.persona_id = p.id and pr.rol = 'deportista') as es_deportista
         from personas p
        where p.id = $1`,
      [personaId]
    )
    if (!rows[0]) return { esAdmin: true, error: ERROR_PERSONA_EXISTENTE_INVALIDA }
    if (rows[0].es_deportista) return { esAdmin: true, error: ERROR_YA_ES_DEPORTISTA }

    await client.query("insert into persona_roles (persona_id, rol, club_id) values ($1, 'deportista', club_unico_id())", [personaId])
    return { esAdmin: true, error: null }
  }, usuarioId)

  if (!resultado.esAdmin) {
    return NextResponse.json({ error: 'No tienes permiso para dar de alta deportistas' }, { status: 403 })
  }
  if (resultado.error) {
    return NextResponse.json({ error: resultado.error }, { status: 400 })
  }
  return NextResponse.json({ ok: true, personaId, rolAnadido: true })
}

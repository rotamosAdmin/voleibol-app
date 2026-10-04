import { NextResponse } from 'next/server'
import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enviarInvitacion } from '@/lib/auth/invitacion'
import {
  crearUsuarioConMetodo,
  validarMetodoAutenticacion,
  type MetodoAutenticacion,
} from '@/lib/auth/altaUsuario'
import { interpretarFechaNacimiento, puedeTenerCuentaPropia } from '@/lib/fechaNacimiento'

const ERROR_DUPLICADO = 'Ya existe una persona con ese nombre, email o nombre de usuario. Usa otros distintos.'
const ERROR_MENOR_DE_14 = 'Un deportista menor de 14 años no puede tener cuenta propia.'
const ERROR_PERSONA_INVALIDA = 'El deportista ya no existe.'
const ERROR_YA_TIENE_CUENTA = 'Este deportista ya tiene cuenta.'

type Resultado = {
  esAdmin: boolean
  error: string | null
  personaId: string | null
  nombrePersona: string | null
  nuevoUsuarioId: string | null
  requiereInvitacion: boolean
}

async function existeCuentaConCredenciales(client: PoolClient, emailTrim: string | null, usernameTrim: string | null) {
  const { rows } = await client.query(
    `select 1 from usuarios where $1::text is not null and email ilike $1
     union all
     select 1 from usuarios where $2::text is not null and username ilike $2
     limit 1`,
    [emailTrim, usernameTrim]
  )
  return rows.length > 0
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
export async function POST(peticion: Request) {
  const usuarioId = await obtenerUsuarioActual()

  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { nombre, fechaNacimiento, mayorDe14SinFecha, crearCuenta, email, username, metodo, personaId } = await peticion.json()
  const creaPersona = !personaId
  const conCuenta = !creaPersona || crearCuenta === true

  if (creaPersona && !nombre?.trim()) {
    return NextResponse.json({ error: 'El nombre es obligatorio' }, { status: 400 })
  }

  const fecha = creaPersona ? interpretarFechaNacimiento(fechaNacimiento ?? '') : null
  if (fecha?.error) {
    return NextResponse.json({ error: fecha.error }, { status: 400 })
  }
  const mayorDe14 = !fecha?.fecha && mayorDe14SinFecha === true
  if (fecha && conCuenta && !puedeTenerCuentaPropia(fecha.fecha?.fechaISO ?? null, mayorDe14)) {
    return NextResponse.json({ error: ERROR_MENOR_DE_14 }, { status: 400 })
  }

  const metodoTrim: MetodoAutenticacion = metodo ?? 'email'
  const { error: errorMetodo, emailTrim, usernameTrim } = conCuenta
    ? validarMetodoAutenticacion(metodoTrim, email, username)
    : { error: null, emailTrim: null, usernameTrim: null }
  if (errorMetodo) {
    return NextResponse.json({ error: errorMetodo }, { status: 400 })
  }

  try {
    const resultado = await conTransaccion<Resultado>(async (client) => {
      const sinCambios = { personaId: null, nombrePersona: null, nuevoUsuarioId: null, requiereInvitacion: false }
      const esAdmin = await comprobarPermiso(client, 'gestionarPersonas')
      if (!esAdmin) return { esAdmin, error: null, ...sinCambios }

      let idPersona: string
      let nombrePersona: string

      if (creaPersona) {
        nombrePersona = nombre.trim()
        const { rows: existentes } = await client.query('select 1 from personas where nombre ilike $1 limit 1', [nombrePersona])
        if (existentes.length > 0 || (await existeCuentaConCredenciales(client, emailTrim, usernameTrim))) {
          return { esAdmin, error: ERROR_DUPLICADO, ...sinCambios }
        }

        const { rows: personaRows } = await client.query<{ id: string }>(
          `insert into personas (nombre, fecha_nacimiento, fecha_nacimiento_solo_anio, mayor_de_14_sin_fecha, club_id)
           values ($1, $2, $3, $4, club_unico_id()) returning id`,
          [nombrePersona, fecha?.fecha?.fechaISO ?? null, fecha?.fecha?.soloAnio ?? false, mayorDe14]
        )
        idPersona = personaRows[0].id

        await client.query(
          "insert into persona_roles (persona_id, rol, club_id) values ($1, 'deportista', club_unico_id())",
          [idPersona]
        )
      } else {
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
        idPersona = personaId
        nombrePersona = persona.nombre
      }

      if (!conCuenta) return { esAdmin, error: null, ...sinCambios, personaId: idPersona, nombrePersona }

      const { id: nuevoUsuarioId, requiereInvitacion } = await crearUsuarioConMetodo(client, idPersona, emailTrim, usernameTrim)

      return { esAdmin, error: null, personaId: idPersona, nombrePersona, nuevoUsuarioId, requiereInvitacion }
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

    return NextResponse.json({ ok: true, personaId: resultado.personaId, conCuenta })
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

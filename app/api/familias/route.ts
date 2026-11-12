import { NextResponse } from 'next/server'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { leerDatosTutor, prepararTutor, responderAltaTutor, responderErrorAltaTutor } from '@/lib/familia/altaTutor'

const ERROR_SIN_HIJOS = 'Selecciona al menos un deportista para vincular a la familia.'
const ERROR_DEPORTISTA_INVALIDO = 'Uno de los deportistas seleccionados ya no es válido.'

// Alta de tutor con cuenta propia (issue #251, Fase 1 del análisis #239;
// modelo de familia como unidad desde la issue #302) — mismo patrón que
// POST /api/deportistas (persona + usuario + persona_roles + enviarInvitacion),
// añadiendo una fila en familias, el vínculo del tutor como su contacto
// principal (familia_tutores) y el vínculo con uno o varios deportistas ya
// existentes (familiares_deportista, colgado de la familia, no del tutor).
// Alimenta app/familia (vista mínima de hijos vinculados). El alta del tutor
// es la de `lib/familia/altaTutor.ts`, compartida con
// POST /api/familias/[id]/tutores (techdebt #908).
//
// Desde la issue #304: `personaId` en vez de `nombre`/`email` vincula como
// tutor a una persona ya existente en el club (p. ej. un deportista), sin
// crear una segunda persona/usuario ni enviar invitación — conserva su
// login actual, solo se le añade el rol `tutor` si no lo tenía ya.
export async function POST(peticion: Request) {
  const usuarioId = await obtenerUsuarioActual()

  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const cuerpo = await peticion.json()
  const { deportistaIds } = cuerpo

  const lectura = leerDatosTutor(cuerpo)
  if (!lectura.ok) return lectura.respuesta
  const datos = lectura.datos

  if (!Array.isArray(deportistaIds) || deportistaIds.length === 0) {
    return NextResponse.json({ error: ERROR_SIN_HIJOS }, { status: 400 })
  }

  try {
    const resultado = await conTransaccion(async (client) => {
      const esAdmin = await comprobarPermiso(client, 'gestionarPersonas')
      const sinCambios = { nuevoUsuarioId: null, username: null, requiereInvitacion: false, contrasenaTemporal: null }
      if (!esAdmin) return { esAdmin, error: null, ...sinCambios }

      const { rows: deportistasValidos } = await client.query<{ id: string }>(
        `select p.id
           from personas p
           join persona_roles pr on pr.persona_id = p.id and pr.rol = 'deportista'
          where p.id = any($1::uuid[])`,
        [deportistaIds]
      )
      if (deportistasValidos.length !== new Set(deportistaIds).size) {
        return { esAdmin, error: ERROR_DEPORTISTA_INVALIDO, ...sinCambios }
      }

      const tutor = await prepararTutor(client, datos, { hijoIds: deportistaIds })
      if (tutor.error !== null) return { esAdmin, error: tutor.error, ...sinCambios }

      const { rows: familiaRows } = await client.query<{ id: string }>(
        'insert into familias (club_id) values (club_unico_id()) returning id'
      )
      const familiaId = familiaRows[0].id

      await client.query(
        'insert into familia_tutores (familia_id, persona_id, es_contacto_principal) values ($1, $2, true)',
        [familiaId, tutor.tutorPersonaId]
      )

      for (const deportistaId of deportistaIds) {
        await client.query(
          'insert into familiares_deportista (familia_id, persona_deportista_id) values ($1, $2)',
          [familiaId, deportistaId]
        )
      }

      return { esAdmin, ...tutor }
    }, usuarioId)

    if (!resultado.esAdmin) {
      return NextResponse.json({ error: 'No tienes permiso para invitar' }, { status: 403 })
    }

    if (resultado.error) {
      return NextResponse.json({ error: resultado.error }, { status: 400 })
    }

    return await responderAltaTutor(resultado, datos)
  } catch (error) {
    return responderErrorAltaTutor(error, 'Error al invitar familia:')
  }
}

import { NextResponse } from 'next/server'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { leerDatosTutor, prepararTutor, responderAltaTutor, responderErrorAltaTutor } from '@/lib/familia/altaTutor'

const ERROR_FAMILIA_INEXISTENTE = 'Esa familia ya no existe.'

/**
 * Añade un segundo (o sucesivo) tutor a una familia ya existente (issue
 * #303) — mismo mecanismo de invitación que `POST /api/familias` (persona +
 * usuario + persona_roles 'tutor' + enviarInvitacion, en
 * `lib/familia/altaTutor.ts`), pero sin crear una familia nueva ni vincular
 * deportistas: solo la fila en `familia_tutores`, siempre con
 * `es_contacto_principal = false` (quien ya lo sea no cambia; marcar a otro
 * como principal es una acción aparte, ver `marcarContactoPrincipal`).
 *
 * Desde la issue #304: `personaId` en vez de `nombre`/`email` vincula como
 * tutor a una persona ya existente en el club, conservando su login actual
 * (mismo criterio que `POST /api/familias`).
 */
export async function POST(peticion: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: familiaId } = await params
  const usuarioId = await obtenerUsuarioActual()

  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const lectura = leerDatosTutor(await peticion.json())
  if (!lectura.ok) return lectura.respuesta
  const datos = lectura.datos

  try {
    const resultado = await conTransaccion(async (client) => {
      const esAdmin = await comprobarPermiso(client, 'gestionarPersonas')
      const sinCambios = { nuevoUsuarioId: null, username: null, requiereInvitacion: false, contrasenaTemporal: null }
      if (!esAdmin) return { esAdmin, error: null, ...sinCambios }

      const { rows: familiaRows } = await client.query('select 1 from familias where id = $1', [familiaId])
      if (familiaRows.length === 0) {
        return { esAdmin, error: ERROR_FAMILIA_INEXISTENTE, ...sinCambios }
      }

      const tutor = await prepararTutor(client, datos, familiaId)
      if (tutor.error !== null) return { esAdmin, error: tutor.error, ...sinCambios }

      await client.query(
        'insert into familia_tutores (familia_id, persona_id, es_contacto_principal) values ($1, $2, false)',
        [familiaId, tutor.tutorPersonaId]
      )

      return { esAdmin, error: null, ...tutor }
    }, usuarioId)

    if (!resultado.esAdmin) {
      return NextResponse.json({ error: 'No tienes permiso para invitar' }, { status: 403 })
    }

    if (resultado.error) {
      const status = resultado.error === ERROR_FAMILIA_INEXISTENTE ? 404 : 400
      return NextResponse.json({ error: resultado.error }, { status })
    }

    return await responderAltaTutor(resultado, datos)
  } catch (error) {
    return responderErrorAltaTutor(error, 'Error al invitar tutor:')
  }
}

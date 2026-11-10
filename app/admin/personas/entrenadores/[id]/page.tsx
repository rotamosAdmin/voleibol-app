import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso, puede } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enmascararDni } from '@/lib/dni'
import { personasConEmailDeRecuperacion } from '@/lib/auth/recuperacion'
import { personasConSegundoFactor } from '@/lib/auth/segundoFactor'
import {
  fechaUltimaInvitacion,
  obtenerEntrenadorFicha,
  obtenerFamiliasTutoradas,
  obtenerEquiposDeEntrenador,
  obtenerReasignacionesDeEntrenador,
} from '@/lib/personas/fichasPersonas'
import FichaEntrenador, { type DatosFichaEntrenador } from './FichaEntrenador'

export default async function PaginaFichaEntrenador({ params }: { params: Promise<{ id: string }> }) {
  const identidad = await exigirPermiso('gestionarPersonas')
  const { id } = await params
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarPersonas'))) return null

    const entrenador = await obtenerEntrenadorFicha(client, id)
    if (!entrenador) return null

    const equipos = await obtenerEquiposDeEntrenador(client, id)
    const historial = await obtenerReasignacionesDeEntrenador(client, id)
    const invitacionEnviadaEn = await fechaUltimaInvitacion(client, id)

    return {
      entrenador: {
        id: entrenador.id,
        personaId: entrenador.persona_id,
        nombre: entrenador.nombre,
        nombrePila: entrenador.nombre_pila,
        primerApellido: entrenador.primer_apellido,
        segundoApellido: entrenador.segundo_apellido,
        email: entrenador.email,
        username: entrenador.username,
        telefono: entrenador.telefono,
        // Enmascarado (feature #581): el completo solo al editar.
        dni: enmascararDni(entrenador.dni),
        email_contacto: entrenador.email_contacto,
        direccion: entrenador.direccion,
        activo: entrenador.activo,
        ultimo_login_en: entrenador.ultimo_login_en,
        incidencias: entrenador.incidencias,
        fecha_baja: entrenador.fecha_baja,
        tieneEmailRecuperacion: (await personasConEmailDeRecuperacion(client, [entrenador.persona_id])).has(entrenador.persona_id),
        tieneSegundoFactor: (await personasConSegundoFactor(client, [entrenador.persona_id])).has(entrenador.persona_id),
      },
      equipos: equipos.map((e) => ({ id: e.id, nombre: e.nombre, temporadaId: e.temporada_id })),
      historial: historial.map((h) => ({
        id: h.id,
        fechaHora: h.fecha_hora,
        equipoNombre: h.equipo_nombre,
        esPartido: h.es_partido,
        anteriorNombre: h.anterior_nombre,
        nuevoNombre: h.nuevo_nombre,
      })),
      familiasTutoradas: await obtenerFamiliasTutoradas(client, entrenador.persona_id),
      invitacionEnviadaEn,
    } satisfies DatosFichaEntrenador
  }, usuarioId)

  if (!datos) notFound()

  return (
    <FichaEntrenador
      datos={datos}
      enlazarEquipos={puede(identidad, 'gestionarDeportivo')}
      puedeSuprimir={puede(identidad, 'suprimirPersonas')}
    />
  )
}

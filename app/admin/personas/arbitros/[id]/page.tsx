import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso, puede } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enmascararDni } from '@/lib/dni'
import { personasConEmailDeRecuperacion } from '@/lib/auth/recuperacion'
import { personasConSegundoFactor } from '@/lib/auth/segundoFactor'
import { fechaUltimaInvitacion, obtenerArbitroFicha, obtenerFamiliasTutoradas } from '@/lib/personas/fichasPersonas'
import { obtenerAsignacionesDeArbitro, obtenerEdicionesAsignables } from '@/lib/ligas/arbitrosLigaDb'
import FichaArbitro, { type DatosFichaArbitro } from './FichaArbitro'
import { esUuid } from '@/lib/validacion'


/**
 * Ficha de un árbitro (feature #875): `id` es el de su cuenta (`usuarios.id`),
 * como en la del entrenador. Asignar y quitar competiciones exige
 * `gestionarDeportivo`; quien solo gestiona personas (secretaría) la consulta.
 */
export default async function PaginaFichaArbitro({ params }: { params: Promise<{ id: string }> }) {
  const identidad = await exigirPermiso('gestionarPersonas')
  const { id } = await params
  if (!esUuid(id)) notFound()
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()
  const puedeAsignar = puede(identidad, 'gestionarDeportivo')

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarPersonas'))) return null

    const arbitro = await obtenerArbitroFicha(client, id)
    if (!arbitro) return null

    return {
      arbitro: {
        id: arbitro.id,
        personaId: arbitro.persona_id,
        nombre: arbitro.nombre,
        nombrePila: arbitro.nombre_pila,
        primerApellido: arbitro.primer_apellido,
        segundoApellido: arbitro.segundo_apellido,
        email: arbitro.email,
        username: arbitro.username,
        telefono: arbitro.telefono,
        // Enmascarado (feature #581): el completo solo al editar.
        dni: enmascararDni(arbitro.dni),
        email_contacto: arbitro.email_contacto,
        direccion: arbitro.direccion,
        activo: arbitro.activo,
        ultimo_login_en: arbitro.ultimo_login_en,
        fecha_baja: arbitro.fecha_baja,
        tieneEmailRecuperacion: (await personasConEmailDeRecuperacion(client, [arbitro.persona_id])).has(arbitro.persona_id),
        tieneSegundoFactor: (await personasConSegundoFactor(client, [arbitro.persona_id])).has(arbitro.persona_id),
      },
      asignaciones: await obtenerAsignacionesDeArbitro(client, arbitro.persona_id),
      ediciones: puedeAsignar ? await obtenerEdicionesAsignables(client) : [],
      familiasTutoradas: await obtenerFamiliasTutoradas(client, arbitro.persona_id),
      invitacionEnviadaEn: await fechaUltimaInvitacion(client, id),
    } satisfies DatosFichaArbitro
  }, usuarioId)

  if (!datos) notFound()

  return <FichaArbitro datos={datos} puedeAsignar={puedeAsignar} puedeSuprimir={puede(identidad, 'suprimirPersonas')} />
}

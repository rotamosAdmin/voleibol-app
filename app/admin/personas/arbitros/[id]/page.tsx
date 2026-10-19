import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso, puede } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enmascararDni } from '@/lib/dni'
import { personasConEmailDeRecuperacion } from '@/lib/auth/recuperacion'
import { obtenerAsignacionesDeArbitro, obtenerEdicionesAsignables } from '@/lib/ligas/arbitrosLigaDb'
import FichaArbitro, { type DatosFichaArbitro } from './FichaArbitro'

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Ficha de un árbitro (feature #875): `id` es el de su cuenta (`usuarios.id`),
 * como en la del entrenador. Asignar y quitar competiciones exige
 * `gestionarDeportivo`; quien solo gestiona personas (secretaría) la consulta.
 */
export default async function PaginaFichaArbitro({ params }: { params: Promise<{ id: string }> }) {
  const identidad = await exigirPermiso('gestionarPersonas')
  const { id } = await params
  if (!RE_UUID.test(id)) notFound()
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()
  const puedeAsignar = puede(identidad, 'gestionarDeportivo')

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarPersonas'))) return null

    const { rows } = await client.query(
      `select u.id, p.id as persona_id, p.nombre, p.nombre_pila, p.primer_apellido, p.segundo_apellido, p.telefono, dfp.dni, p.email as email_contacto, p.direccion,
              u.email, u.username, u.activo, u.ultimo_login_en, p.fecha_baja
         from usuarios u
         join personas p on p.id = u.persona_id
         join persona_roles pr on pr.persona_id = p.id and pr.rol = 'arbitro'
         left join datos_federativos_persona dfp on dfp.persona_id = p.id
        where u.id = $1`,
      [id]
    )
    const arbitro = rows[0]
    if (!arbitro) return null

    const { rows: invitacionRows } = await client.query<{ creado_en: string }>(
      `select creado_en from tokens_credencial
        where usuario_id = $1 and tipo = 'invitacion'
        order by creado_en desc
        limit 1`,
      [id]
    )

    return {
      arbitro: {
        id: arbitro.id as string,
        personaId: arbitro.persona_id as string,
        nombre: arbitro.nombre as string,
        nombrePila: arbitro.nombre_pila as string,
        primerApellido: arbitro.primer_apellido as string,
        segundoApellido: arbitro.segundo_apellido as string | null,
        email: arbitro.email as string | null,
        username: arbitro.username as string | null,
        telefono: arbitro.telefono as string | null,
        // Enmascarado (feature #581): el completo solo al editar.
        dni: enmascararDni(arbitro.dni as string | null),
        email_contacto: arbitro.email_contacto as string | null,
        direccion: arbitro.direccion as string | null,
        activo: arbitro.activo as boolean,
        ultimo_login_en: arbitro.ultimo_login_en as string | null,
        fecha_baja: arbitro.fecha_baja as string | null,
        tieneEmailRecuperacion: (await personasConEmailDeRecuperacion(client, [arbitro.persona_id])).has(arbitro.persona_id),
      },
      asignaciones: await obtenerAsignacionesDeArbitro(client, arbitro.persona_id as string),
      ediciones: puedeAsignar ? await obtenerEdicionesAsignables(client) : [],
      invitacionEnviadaEn: invitacionRows[0]?.creado_en ?? null,
    } satisfies DatosFichaArbitro
  }, usuarioId)

  if (!datos) notFound()

  return <FichaArbitro datos={datos} puedeAsignar={puedeAsignar} puedeSuprimir={puede(identidad, 'suprimirPersonas')} />
}

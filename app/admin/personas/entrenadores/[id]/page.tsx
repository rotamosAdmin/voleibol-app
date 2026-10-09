import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso, puede } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enmascararDni } from '@/lib/dni'
import { personasConEmailDeRecuperacion } from '@/lib/auth/recuperacion'
import FichaEntrenador, { type DatosFichaEntrenador } from './FichaEntrenador'

export default async function PaginaFichaEntrenador({ params }: { params: Promise<{ id: string }> }) {
  const identidad = await exigirPermiso('gestionarPersonas')
  const { id } = await params
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarPersonas'))) return null

    const { rows: entrenadorRows } = await client.query(
      `select u.id, p.id as persona_id, p.nombre, p.nombre_pila, p.primer_apellido, p.segundo_apellido, p.telefono, dfp.dni, p.email as email_contacto, p.direccion,
              u.email, u.username, u.activo, u.ultimo_login_en, p.fecha_baja,
              coalesce(inc.total, 0)::int as incidencias
         from usuarios u
         join personas p on p.id = u.persona_id
         join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
         left join datos_federativos_persona dfp on dfp.persona_id = p.id
         left join lateral (
           select count(*) as total from incidencias i where i.reportado_por = u.id
         ) inc on true
        where u.id = $1`,
      [id]
    )
    const entrenador = entrenadorRows[0]
    if (!entrenador) return null

    const { rows: equipos } = await client.query<{ id: string; nombre: string; temporada_id: string }>(
      `select e.id, e.nombre, e.temporada_id
         from equipos e
        where e.entrenador_principal_id = $1 or e.entrenador_secundario_id = $1
        order by e.nombre`,
      [id]
    )

    const { rows: historial } = await client.query(
      `select h.id, h.fecha_hora, e.nombre as equipo_nombre, (h.partido_id is not null) as es_partido,
              pa.nombre as anterior_nombre, pn.nombre as nuevo_nombre
         from historial_reasignaciones h
         left join equipos e on e.id = h.equipo_id
         left join usuarios ua on ua.id = h.entrenador_anterior_id
         left join personas pa on pa.id = ua.persona_id
         left join usuarios un on un.id = h.entrenador_nuevo_id
         left join personas pn on pn.id = un.persona_id
        where h.entrenador_anterior_id = $1 or h.entrenador_nuevo_id = $1
        order by h.fecha_hora desc
        limit 20`,
      [id]
    )

    const { rows: invitacionRows } = await client.query<{ creado_en: string }>(
      `select creado_en from tokens_credencial
        where usuario_id = $1 and tipo = 'invitacion'
        order by creado_en desc
        limit 1`,
      [id]
    )

    return {
      entrenador: {
        id: entrenador.id as string,
        personaId: entrenador.persona_id as string,
        nombre: entrenador.nombre as string,
        nombrePila: entrenador.nombre_pila as string,
        primerApellido: entrenador.primer_apellido as string,
        segundoApellido: entrenador.segundo_apellido as string | null,
        email: entrenador.email as string | null,
        username: entrenador.username as string | null,
        telefono: entrenador.telefono as string | null,
        // Enmascarado (feature #581): el completo solo al editar.
        dni: enmascararDni(entrenador.dni as string | null),
        email_contacto: entrenador.email_contacto as string | null,
        direccion: entrenador.direccion as string | null,
        activo: entrenador.activo as boolean,
        ultimo_login_en: entrenador.ultimo_login_en as string | null,
        incidencias: entrenador.incidencias as number,
        fecha_baja: entrenador.fecha_baja as string | null,
        tieneEmailRecuperacion: (await personasConEmailDeRecuperacion(client, [entrenador.persona_id])).has(entrenador.persona_id),
      },
      equipos: equipos.map((e) => ({ id: e.id, nombre: e.nombre, temporadaId: e.temporada_id })),
      historial: historial.map((h: any) => ({
        id: h.id as string,
        fechaHora: h.fecha_hora as string,
        equipoNombre: h.equipo_nombre as string | null,
        esPartido: h.es_partido as boolean,
        anteriorNombre: h.anterior_nombre as string | null,
        nuevoNombre: h.nuevo_nombre as string | null,
      })),
      invitacionEnviadaEn: invitacionRows[0]?.creado_en ?? null,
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

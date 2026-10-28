import type { PoolClient } from 'pg'

/**
 * Copia de los datos de una persona para los derechos de acceso (art. 15
 * RGPD) y portabilidad (art. 20), en JSON (feature #585,
 * compliance/07-procedimiento-derechos.md). Incluye lo que la app guarda de
 * ella, no datos de terceros: de su familia solo los vínculos, no los datos
 * de los demás miembros.
 *
 * Lee con `client` dentro de la transacción de quien llama, que ya ha
 * comprobado el permiso; no registra nada (lo hace la Server Action con
 * `registrar_exportacion_datos`). Devuelve null si la persona no existe.
 */
export async function obtenerDatosExportablesPersona(client: PoolClient, personaId: string) {
  const { rows: personaRows } = await client.query(
    `select p.id, p.nombre, p.fecha_nacimiento, p.fecha_nacimiento_solo_anio, p.mayor_de_14_sin_fecha, p.telefono, p.email,
            p.direccion, p.created_at, p.fecha_baja, p.suprimida_en, dfp.dni
       from personas_completas p
       left join datos_federativos_persona dfp on dfp.persona_id = p.id
      where p.id = $1`,
    [personaId]
  )
  const persona = personaRows[0]
  if (!persona) return null

  const { rows: cuentas } = await client.query(
    `select u.email, u.username, u.activo, u.created_at, u.ultimo_login_en,
            coalesce((select cr.tiene_google from estado_credenciales_usuario(u.id) cr), false) as acceso_con_google
       from usuarios_completos u
      where u.persona_id = $1`,
    [personaId]
  )

  const { rows: roles } = await client.query<{ rol: string }>(
    'select rol from persona_roles where persona_id = $1 order by rol',
    [personaId]
  )

  const { rows: familias } = await client.query(
    `select familia_id, 'tutor' as vinculo, es_contacto_principal from familia_tutores where persona_id = $1
     union all
     select familia_id, 'deportista' as vinculo, null from familiares_deportista where persona_deportista_id = $1`,
    [personaId]
  )

  const { rows: equipos } = await client.query(
    `select e.nombre as equipo, e.categoria, t.nombre as temporada, ed.fecha_alta, ed.fecha_baja, ed.dorsal_camiseta as dorsal,
            coalesce(
              (select array_agg(edp.posicion order by edp.es_principal desc, edp.posicion)
                 from equipo_deportista_posiciones edp
                where edp.equipo_deportista_id = ed.id),
              '{}'
            ) as posiciones
       from equipo_deportistas ed
       join equipos e on e.id = ed.equipo_id
       join temporadas t on t.id = e.temporada_id
      where ed.persona_id = $1
      order by ed.fecha_alta`,
    [personaId]
  )

  const { rows: asistencias } = await client.query(
    `select ev.fecha_hora, ev.tipo, e.nombre as equipo, ae.estado, ae.motivo, ae.respondido_en
       from asistencias_evento ae
       join eventos ev on ev.id = ae.evento_id
       join equipos e on e.id = ev.equipo_id
      where ae.deportista_id = $1
      order by ev.fecha_hora`,
    [personaId]
  )

  // Feature #546: partidos en los que ha estado convocada.
  const { rows: convocatorias } = await client.query(
    `select ev.fecha_hora, e.nombre as equipo, p.rival, cp.created_at as convocada_en
       from convocatorias_partido cp
       join partidos p on p.id = cp.partido_id
       join eventos ev on ev.id = p.evento_id
       join equipos e on e.id = ev.equipo_id
      where cp.deportista_id = $1
      order by ev.fecha_hora`,
    [personaId]
  )

  const { rows: acuses } = await client.query(
    `select tl.tipo as texto, tl.version, a.aceptado_en, a.en_nombre_de_persona_id is not null as en_nombre_de_un_menor,
            a.ip, a.user_agent
       from aceptaciones_textos_legales a
       join textos_legales tl on tl.id = a.texto_legal_id
      where a.en_nombre_de_persona_id = $1
         or a.usuario_id in (select u.id from usuarios u where u.persona_id = $1)
      order by a.aceptado_en`,
    [personaId]
  )

  return {
    exportado_en: new Date().toISOString(),
    persona,
    cuentas,
    roles: roles.map((r) => r.rol),
    familias,
    equipos,
    asistencias,
    convocatorias,
    acuses,
  }
}

export type DatosExportablesPersona = NonNullable<Awaited<ReturnType<typeof obtenerDatosExportablesPersona>>>

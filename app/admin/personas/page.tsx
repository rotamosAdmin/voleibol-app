import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso, puede } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { nombreAgregadoFamilia } from '@/lib/familia/nombreFamilia'
import { personasConEmailDeRecuperacion } from '@/lib/auth/recuperacion'
import PersonasExplorer, { type Arbitro, type Entrenador, type Deportista, type Familia } from './PersonasExplorer'

export default async function PaginaPersonas() {
  const identidad = await exigirPermiso('gestionarPersonas')
  const usuarioId = await obtenerUsuarioActual()

  const datos = usuarioId
    ? await conTransaccion(async (client) => {
        if (!(await comprobarPermiso(client, 'gestionarPersonas'))) {
          return { entrenadores: [] as Entrenador[], arbitros: [] as Arbitro[], deportistas: [] as Deportista[], familias: [] as Familia[], error: { message: 'No tienes permiso para ver esto' } }
        }

        const { rows: entrenadores } = await client.query<Entrenador>(
          `select u.id, p.id as persona_id, p.nombre, p.telefono, p.email as email_contacto, p.direccion,
                  u.email, u.username, u.activo, u.ultimo_login_en, p.fecha_baja,
                  coalesce(eq.equipos, '{}') as equipos,
                  coalesce(eq.temporadas, '{}') as temporadas,
                  coalesce(inc.total, 0)::int as incidencias
             from usuarios u
             join personas p on p.id = u.persona_id
             join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
             left join lateral (
               select array_agg(distinct e.nombre order by e.nombre) as equipos,
                      array_agg(distinct t.nombre) as temporadas
                 from equipos e
                 join temporadas t on t.id = e.temporada_id
                where e.entrenador_principal_id = u.id or e.entrenador_secundario_id = u.id
             ) eq on true
             left join lateral (
               select count(*) as total from incidencias i where i.reportado_por = u.id
             ) inc on true
            order by p.nombre`
        )

        // Árbitros (feature #875): con las ediciones de liga que tienen asignadas.
        const { rows: arbitros } = await client.query<Arbitro>(
          `select u.id, p.id as persona_id, p.nombre, p.telefono, p.email as email_contacto, p.direccion,
                  u.email, u.username, u.activo, u.ultimo_login_en, p.fecha_baja,
                  coalesce(asg.total, 0)::int as asignaciones,
                  coalesce(asg.competiciones, '{}') as competiciones
             from usuarios u
             join personas p on p.id = u.persona_id
             join persona_roles pr on pr.persona_id = p.id and pr.rol = 'arbitro'
             left join lateral (
               select count(*) as total,
                      array_agg(distinct (pc.nombre || ' · ' || t.nombre)) as competiciones
                 from liga_arbitros_asignaciones a
                 join liga_ediciones e on e.id = a.edicion_id
                 join proveedores_competicion pc on pc.id = e.proveedor_id
                 join temporadas t on t.id = e.temporada_id
                where a.persona_id = p.id
             ) asg on true
            order by p.nombre`
        )

        const { rows: deportistas } = await client.query<Deportista>(
          `select p.id, u.id as usuario_id, p.nombre, p.telefono, p.email as email_contacto, p.direccion,
                  u.email, u.username, coalesce(u.activo, true) as activo, u.ultimo_login_en, p.fecha_baja,
                  coalesce(eq.equipos, '{}') as equipos,
                  coalesce(eq.categorias, '{}') as categorias,
                  coalesce(eq.temporadas, '{}') as temporadas
             from personas p
             join persona_roles pr on pr.persona_id = p.id and pr.rol = 'deportista'
             left join usuarios u on u.persona_id = p.id
             left join lateral (
               select array_agg(distinct e.nombre order by e.nombre) as equipos,
                      array_agg(distinct e.categoria) as categorias,
                      array_agg(distinct t.nombre) as temporadas
                 from equipo_deportistas ej
                 join equipos e on e.id = ej.equipo_id
                 join temporadas t on t.id = e.temporada_id
                where ej.persona_id = p.id and ej.fecha_baja is null
             ) eq on true
            order by p.nombre`
        )

        // Feature #646: la llave envía el enlace si hay algún email de
        // destino (propio, de contacto o de los tutores) y, si no, genera una
        // contraseña temporal.
        const conEmail = await personasConEmailDeRecuperacion(client, [
          ...entrenadores.map((e) => e.persona_id),
          ...arbitros.map((a) => a.persona_id),
          ...deportistas.map((d) => d.id),
        ])
        for (const e of entrenadores) e.tiene_email_recuperacion = conEmail.has(e.persona_id)
        for (const a of arbitros) a.tiene_email_recuperacion = conEmail.has(a.persona_id)
        for (const d of deportistas) d.tiene_email_recuperacion = conEmail.has(d.id)

        // Agrupado por unidad familiar, no una fila por tutor (issue #303) —
        // antes de la #303 esta consulta partía de `usuarios`/`persona_roles`
        // (rol tutor) y por eso una familia con dos tutores aparecía dos
        // veces en el listado.
        const { rows: familiasRows } = await client.query<{
          id: string
          activo: boolean
          hijos: string[]
          equipos: string[]
          temporadas: string[]
        }>(
          `select f.id, f.activo,
                  coalesce(hi.hijos, '{}') as hijos,
                  coalesce(eq.equipos, '{}') as equipos,
                  coalesce(eq.temporadas, '{}') as temporadas
             from familias f
             left join lateral (
               select array_agg(distinct ph.nombre order by ph.nombre) as hijos
                 from familiares_deportista fj
                 join personas ph on ph.id = fj.persona_deportista_id
                where fj.familia_id = f.id
             ) hi on true
             left join lateral (
               select array_agg(distinct e.nombre order by e.nombre) as equipos,
                      array_agg(distinct t.nombre) as temporadas
                 from familiares_deportista fj
                 join equipo_deportistas ej on ej.persona_id = fj.persona_deportista_id and ej.fecha_baja is null
                 join equipos e on e.id = ej.equipo_id
                 join temporadas t on t.id = e.temporada_id
                where fj.familia_id = f.id
             ) eq on true
            order by f.created_at`
        )

        const { rows: tutoresRows } = await client.query<{
          familia_id: string
          nombre: string
          primer_apellido: string
          telefono: string | null
          email: string | null
          username: string | null
          es_contacto_principal: boolean
        }>(
          `select ft.familia_id, p.nombre, p.primer_apellido, p.telefono, u.email, u.username, ft.es_contacto_principal
             from familia_tutores ft
             join personas p on p.id = ft.persona_id
             join usuarios u on u.persona_id = p.id
            order by ft.es_contacto_principal desc, p.nombre`
        )

        const familias: Familia[] = familiasRows.map((f) => {
          const tutores = tutoresRows
            .filter((t) => t.familia_id === f.id)
            .map((t) => ({
              nombre: t.nombre,
              telefono: t.telefono,
              email: t.email,
              username: t.username,
              esContactoPrincipal: t.es_contacto_principal,
            }))
          const contactoPrincipal = tutores.find((t) => t.esContactoPrincipal) ?? tutores[0] ?? null

          return {
            id: f.id,
            nombre: nombreAgregadoFamilia(tutoresRows.filter((t) => t.familia_id === f.id).map((t) => t.primer_apellido)),
            activo: f.activo,
            tutores,
            contactoPrincipal,
            hijos: f.hijos,
            equipos: f.equipos,
            temporadas: f.temporadas,
          }
        })

        const { rows: deportistasDisponibles } = await client.query<{ id: string; nombre: string }>(
          `select p.id, p.nombre
             from personas p
             join persona_roles pr on pr.persona_id = p.id and pr.rol = 'deportista'
            order by p.nombre`
        )

        // Personas con usuario propio, para vincular como tutor de una familia
        // nueva sin invitar a alguien duplicado (issue #304). Excluye al admin
        // (issue #387): su email no puede quedar expuesto en este selector ni
        // vincularse como tutor.
        const { rows: personasVinculables } = await client.query<{
          id: string
          nombre: string
          email: string | null
          username: string | null
        }>(
          `select p.id, p.nombre, u.email, u.username
             from personas p
             join usuarios u on u.persona_id = p.id
            where not exists (
              select 1 from persona_roles pr where pr.persona_id = p.id and pr.rol = 'admin'
            )
            order by p.nombre`
        )

        return { entrenadores, arbitros, deportistas, familias, deportistasDisponibles, personasVinculables, error: null as { message: string } | null }
      }, usuarioId)
    : {
        entrenadores: [] as Entrenador[],
        arbitros: [] as Arbitro[],
        deportistas: [] as Deportista[],
        familias: [] as Familia[],
        deportistasDisponibles: [] as { id: string; nombre: string }[],
        personasVinculables: [] as { id: string; nombre: string; email: string | null; username: string | null }[],
        error: null as { message: string } | null,
      }

  return (
    <PersonasExplorer
      entrenadoresIniciales={datos.entrenadores}
      arbitrosIniciales={datos.arbitros}
      deportistasIniciales={datos.deportistas}
      familiasIniciales={datos.familias}
      deportistasDisponibles={datos.deportistasDisponibles ?? []}
      personasVinculables={datos.personasVinculables ?? []}
      puedeAltaAdministracion={puede(identidad, 'gestionarAdministradores')}
      puedeImportarDeportistas={puede(identidad, 'gestionarDeportivo')}
      error={datos.error?.message ?? null}
    />
  )
}

import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { nombreAgregadoFamilia } from '@/lib/familia/nombreFamilia'
import PersonasExplorer, { type Entrenador, type Deportista, type Familia } from './PersonasExplorer'

export default async function PaginaPersonas() {
  const usuarioId = await obtenerUsuarioActual()

  const datos = usuarioId
    ? await conTransaccion(async (client) => {
        const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
        if (!adminRows[0]?.es_admin) {
          return { entrenadores: [] as Entrenador[], deportistas: [] as Deportista[], familias: [] as Familia[], error: { message: 'Solo un administrador puede ver esto' } }
        }

        const { rows: entrenadores } = await client.query<Entrenador>(
          `select u.id, p.nombre, p.telefono, p.dni, p.email as email_contacto, p.direccion, p.foto_url,
                  u.email, u.activo, u.ultimo_login_en,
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

        const { rows: deportistas } = await client.query<Deportista>(
          `select u.id, p.nombre, p.telefono, p.dni, p.email as email_contacto, p.direccion, p.foto_url,
                  u.email, u.activo, u.ultimo_login_en,
                  coalesce(eq.equipos, '{}') as equipos,
                  coalesce(eq.categorias, '{}') as categorias,
                  coalesce(eq.temporadas, '{}') as temporadas
             from usuarios u
             join personas p on p.id = u.persona_id
             join persona_roles pr on pr.persona_id = p.id and pr.rol = 'jugador'
             left join lateral (
               select array_agg(distinct e.nombre order by e.nombre) as equipos,
                      array_agg(distinct e.categoria) as categorias,
                      array_agg(distinct t.nombre) as temporadas
                 from equipo_jugadores ej
                 join equipos e on e.id = ej.equipo_id
                 join temporadas t on t.id = e.temporada_id
                where ej.persona_id = p.id and ej.fecha_baja is null
             ) eq on true
            order by p.nombre`
        )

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
                 from familiares_jugador fj
                 join personas ph on ph.id = fj.persona_jugador_id
                where fj.familia_id = f.id
             ) hi on true
             left join lateral (
               select array_agg(distinct e.nombre order by e.nombre) as equipos,
                      array_agg(distinct t.nombre) as temporadas
                 from familiares_jugador fj
                 join equipo_jugadores ej on ej.persona_id = fj.persona_jugador_id and ej.fecha_baja is null
                 join equipos e on e.id = ej.equipo_id
                 join temporadas t on t.id = e.temporada_id
                where fj.familia_id = f.id
             ) eq on true
            order by f.created_at`
        )

        const { rows: tutoresRows } = await client.query<{
          familia_id: string
          nombre: string
          telefono: string | null
          email: string
          es_contacto_principal: boolean
        }>(
          `select ft.familia_id, p.nombre, p.telefono, u.email, ft.es_contacto_principal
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
              esContactoPrincipal: t.es_contacto_principal,
            }))
          const contactoPrincipal = tutores.find((t) => t.esContactoPrincipal) ?? tutores[0] ?? null

          return {
            id: f.id,
            nombre: nombreAgregadoFamilia(tutores.map((t) => t.nombre)),
            activo: f.activo,
            tutores,
            contactoPrincipal,
            hijos: f.hijos,
            equipos: f.equipos,
            temporadas: f.temporadas,
          }
        })

        const { rows: jugadoresDisponibles } = await client.query<{ id: string; nombre: string }>(
          `select p.id, p.nombre
             from personas p
             join persona_roles pr on pr.persona_id = p.id and pr.rol = 'jugador'
            order by p.nombre`
        )

        // Personas con usuario propio, para vincular como tutor de una familia
        // nueva sin invitar a alguien duplicado (issue #304). Excluye al admin
        // (issue #387): su email no puede quedar expuesto en este selector ni
        // vincularse como tutor.
        const { rows: personasVinculables } = await client.query<{ id: string; nombre: string; email: string }>(
          `select p.id, p.nombre, u.email
             from personas p
             join usuarios u on u.persona_id = p.id
            where not exists (
              select 1 from persona_roles pr where pr.persona_id = p.id and pr.rol = 'admin'
            )
            order by p.nombre`
        )

        return { entrenadores, deportistas, familias, jugadoresDisponibles, personasVinculables, error: null as { message: string } | null }
      }, usuarioId)
    : {
        entrenadores: [] as Entrenador[],
        deportistas: [] as Deportista[],
        familias: [] as Familia[],
        jugadoresDisponibles: [] as { id: string; nombre: string }[],
        personasVinculables: [] as { id: string; nombre: string; email: string }[],
        error: null as { message: string } | null,
      }

  return (
    <PersonasExplorer
      entrenadoresIniciales={datos.entrenadores}
      deportistasIniciales={datos.deportistas}
      familiasIniciales={datos.familias}
      jugadoresDisponibles={datos.jugadoresDisponibles ?? []}
      personasVinculables={datos.personasVinculables ?? []}
      error={datos.error?.message ?? null}
    />
  )
}

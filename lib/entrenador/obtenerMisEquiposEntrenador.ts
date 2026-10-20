import { conTransaccion } from '@/lib/db/conTransaccion'
import { escudoDelClubPropio } from '@/lib/competiciones/escudoDelClubPropio'
import {
  obtenerMiEquipoDeportista,
  type ContactoDeportista,
  type MiEquipoDeportista,
} from '@/lib/deportista/obtenerMiEquipoDeportista'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { calcularEdad } from '@/lib/fechaNacimiento'
import { zonaClubDe } from '@/lib/club'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'

export type EquipoConDetalleEntrenador = {
  id: string
  nombre: string
  categoria: string | null
  genero: string | null
  tipoLiga: string | null
  /** `competiciones.grupo` (si hay competición enlazada), `null` si no — issue #529. */
  grupo: string | null
  /** Escudo del club (no hay escudo por equipo) — mismo origen que `obtenerMiEquipoDeportista`, issue #529. */
  escudoUrl: string | null
  deportistasActivos: number
}

/**
 * Equipos donde el usuario es entrenador principal o secundario, con el
 * detalle que necesita la tarjeta "Mis equipos" del Dashboard (issue #508,
 * `getCoachTeams`): categoría/género/tipo de liga y tamaño del roster activo
 * (`equipo_deportistas.fecha_baja is null`). Distinta de
 * `obtenerEquiposEntrenador` (`lib/entrenador/gestionarMensajeEquipo.ts`,
 * `{id, nombre}`, usada por el selector de comunicados) para no ensanchar su
 * tipo de retorno y arriesgar a sus llamantes ya existentes.
 *
 * Issue #529 (`MisEquiposEntrenador`): añade grupo y escudo con el mismo
 * criterio que `obtenerMiEquipoDeportista` — cualquier competición enlazada
 * del equipo, priorizando una con `grupo` relleno (`lateral ... limit 1`), y
 * escudo del proxy del proveedor (id del club de la temporada del equipo,
 * feature #751) con `clubes.escudo_url` de respaldo.
 */
export async function obtenerMisEquiposEntrenador(usuarioId: string): Promise<EquipoConDetalleEntrenador[]> {
  return conTransaccion(async (client) => {
    const { rows } = await client.query<{
      id: string
      nombre: string
      categoria: string | null
      genero: string | null
      tipo_liga: string | null
      escudo_url: string | null
      grupo: string | null
      proveedor_code: string | null
      club_id_externo: string | null
      deportistas_activos: string
    }>(
      `select eq.id, eq.nombre, eq.categoria, eq.genero, eq.tipo_liga, cl.escudo_url,
              comp.grupo, comp.proveedor_code, comp.club_id_externo,
              (select count(*) from equipo_deportistas ed
                where ed.equipo_id = eq.id and ed.fecha_baja is null) as deportistas_activos
         from equipos eq
         join clubes cl on cl.id = eq.club_id
         left join lateral (
           select c.grupo, pc.code as proveedor_code, o.configuracion->>'clubId' as club_id_externo
             from competiciones c
             join proveedores_competicion pc on pc.id = c.proveedor_id
             left join temporada_organizadores o on o.temporada_id = eq.temporada_id and o.proveedor_id = c.proveedor_id
            where c.equipo_id = eq.id
            order by c.grupo nulls last
            limit 1
         ) comp on true
        where eq.entrenador_principal_id = $1 or eq.entrenador_secundario_id = $1
        order by eq.nombre`,
      [usuarioId]
    )
    return rows.map((r) => ({
      id: r.id,
      nombre: r.nombre,
      categoria: r.categoria,
      genero: r.genero,
      tipoLiga: r.tipo_liga,
      grupo: r.grupo,
      escudoUrl: escudoDelClubPropio(r.proveedor_code, r.club_id_externo) ?? r.escudo_url,
      deportistasActivos: Number(r.deportistas_activos),
    }))
  }, usuarioId)
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Detalle de un equipo del entrenador (issue #529) — jugadoras con dorsal y
 * posición, cuerpo técnico e información, en la misma forma que
 * `obtenerMiEquipoDeportista` para reutilizar `DetalleMiEquipoModal` tal
 * cual (decisión explícita del usuario: "similar a detalleMiEquipo.png").
 * `null` si el equipo no es suyo (ni principal ni secundario): el `equipoId`
 * llega del cliente vía Server Action y `obtenerMiEquipoDeportista` no
 * comprueba propiedad por sí misma.
 *
 * Feature #605: con `verContactoDeportistas`, cada jugadora lleva además su
 * `contacto` (edad y teléfonos de sus tutores). Se añade aquí, no en
 * `obtenerMiEquipoDeportista`, que también sirve a la vista Deportista.
 */
export async function obtenerDetalleEquipoEntrenador(usuarioId: string, equipoId: string): Promise<MiEquipoDeportista | null> {
  // Un id mal formado haría fallar el cast a uuid de Postgres: se trata igual que un equipo ajeno.
  if (!UUID.test(equipoId)) return null
  const acceso = await conTransaccion(async (client) => {
    const { rowCount } = await client.query(
      `select 1 from equipos
        where id = $1 and (entrenador_principal_id = $2 or entrenador_secundario_id = $2)`,
      [equipoId, usuarioId]
    )
    if ((rowCount ?? 0) === 0) return null
    return { verContacto: await comprobarPermiso(client, 'verContactoDeportistas') }
  }, usuarioId)
  if (!acceso) return null
  const equipo = await obtenerMiEquipoDeportista([equipoId], null, usuarioId)
  if (!equipo || !acceso.verContacto) return equipo
  const contactos = await obtenerContactoDeportistas(
    equipo.jugadores.map((j) => j.personaId),
    usuarioId
  )
  return {
    ...equipo,
    jugadores: equipo.jugadores.map((j) => ({
      ...j,
      contacto: contactos.get(j.personaId) ?? { edad: null, telefonosTutores: [] },
    })),
  }
}

/**
 * Edad y teléfono del tutor de unos deportistas (feature #605, matriz de la
 * #581): lo único que ve el entrenador de los deportistas de sus equipos.
 * Solo se leen `fecha_nacimiento` (para la edad; la fecha nunca sale de
 * aquí) y `telefono` de los tutores con familia activa y sin baja — ni DNI,
 * ni dirección, ni email, ni el nombre del tutor. Quien llama ya ha
 * comprobado que los deportistas son de un equipo suyo.
 */
async function obtenerContactoDeportistas(personaIds: string[], usuarioId: string): Promise<Map<string, ContactoDeportista>> {
  if (personaIds.length === 0) return new Map()
  return conTransaccion(async (client) => {
    const { rows } = await client.query<{ id: string; fecha_nacimiento: string | null; telefonos: string[] }>(
      `select p.id, to_char(p.fecha_nacimiento, 'YYYY-MM-DD') as fecha_nacimiento,
              coalesce(array_agg(distinct t.telefono) filter (where t.telefono is not null), '{}') as telefonos
         from personas p
         left join familiares_deportista fd on fd.persona_deportista_id = p.id
         left join familias f on f.id = fd.familia_id and f.activo
         left join familia_tutores ft on ft.familia_id = f.id
         left join personas t on t.id = ft.persona_id and t.fecha_baja is null and btrim(t.telefono) <> ''
        where p.id = any($1::uuid[])
        group by p.id`,
      [personaIds]
    )
    const hoy = fechaHoyEnZonaClub(await zonaClubDe(client)).fechaISO
    return new Map(
      rows.map((r) => [
        r.id,
        {
          // Con solo el año se guarda el 31/12 (feature #579): calcularEdad da la edad mínima.
          edad: r.fecha_nacimiento ? calcularEdad(r.fecha_nacimiento, hoy) : null,
          telefonosTutores: r.telefonos,
        },
      ])
    )
  }, usuarioId)
}

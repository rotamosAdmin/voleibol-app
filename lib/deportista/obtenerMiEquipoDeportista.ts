import { conTransaccion } from '@/lib/db/conTransaccion'
import type { Capitania } from '@/lib/capitaniaEquipo'
import { escudoDelClubPropio } from '@/lib/competiciones/escudoDelClubPropio'

export type JugadorDeMiEquipo = {
  personaId: string
  nombre: string
  dorsal: number | null
  posiciones: { posicion: string; esPrincipal: boolean }[]
  /** Feature #640: capitán/a o subcapitán/a del equipo, `null` si no tiene cargo. */
  capitania: Capitania | null
  /** "YYYY-MM-DD" del alta en el equipo — feature #640, para ordenar la plantilla por fecha de alta. */
  fechaAlta: string
  /** El propio deportista logueado — issue #441, decisión explícita del usuario: se destaca en la tarjeta resumen. Siempre `false` desde el detalle de equipo del entrenador (issue #529). */
  esYo: boolean
  /**
   * Solo desde el detalle de equipo del entrenador (feature #605,
   * `obtenerDetalleEquipoEntrenador`); nunca lo rellena esta función, o una
   * deportista vería el teléfono de las familias de sus compañeras.
   */
  contacto?: ContactoDeportista
}

export type ContactoDeportista = {
  /** Años cumplidos; con solo el año de nacimiento, la edad mínima (31/12). `null` sin fecha. */
  edad: number | null
  /** Teléfono de cada tutor activo de sus familias, sin nombre ni ningún otro dato del tutor. */
  telefonosTutores: string[]
}

export type MiembroCuerpoTecnico = {
  rol: 'principal' | 'secundario'
  nombre: string
}

export type MiEquipoDeportista = {
  id: string
  nombre: string
  categoria: string | null
  genero: string | null
  tipoLiga: string | null
  /** `competiciones.grupo` del equipo (si hay competición sincronizada enlazada), `null` si no. */
  grupo: string | null
  /** Escudo del club — no existe escudo por equipo. Ver la función para el origen. */
  escudoUrl: string | null
  jugadores: JugadorDeMiEquipo[]
  cuerpoTecnico: MiembroCuerpoTecnico[]
}

/**
 * Datos de "Mi equipo" del Dashboard del Jugador (issue #441, épica #430,
 * mockups `miEquipo.png`/`detalleMiEquipo.png`). Un deportista puede tener
 * alta activa en más de un equipo a la vez (convocatorias puntuales de
 * categoría superior, mismo caso que `obtenerFichaDeportista`); sin mockup
 * que contemple varios equipos en esta tarjeta, se toma el primero de
 * `equipoIds` (ya viene ordenado por nombre desde `obtenerFichaDeportista`).
 *
 * El escudo es el del club (no hay escudo por equipo en el modelo de datos):
 * si el equipo tiene una competición enlazada de un proveedor con escudo
 * (`fmvb`/`rfevb`) y el id del club en ese organizador está configurado
 * para la temporada del equipo (`temporada_organizadores`, feature #751 —
 * antes, una variable de entorno), se usa el proxy
 * `/api/escudos/[proveedor]/[clubIdExterno]` (mismo mecanismo que
 * `ClasificacionCard`/`DetalleProximoPartidoModal`, issues #460/#477/#505),
 * con `clubes.escudo_url` como respaldo manual en cualquier otro caso (sin
 * competición enlazada, proveedor sin escudo, o id del club sin
 * configurar). Issue #505 (antes solo existía FMVB): a diferencia de la
 * versión anterior, ya no basta con que el id del club de FMVB esté
 * configurado — tiene que ser el proveedor de la competición real de este
 * equipo, o un club con equipos en varias federaciones mostraría siempre el
 * escudo de la primera que se configurase, sin importar en cuál compite
 * cada equipo. El grupo no vive en `equipos`
 * sino en `competiciones.grupo` (vía `competiciones.equipo_id`, mismo
 * origen que `obtenerClasificaciones`) — a diferencia de
 * `obtenerProximoPartidoDeportista` no hay un partido concreto que
 * desambigüe la competición enlazada, así que se toma cualquiera
 * (`limit 1`, priorizando una con `grupo` relleno).
 *
 * Cuerpo técnico: únicos roles que existen en `equipos`
 * (`entrenador_principal_id`/`entrenador_secundario_id`, issue #441,
 * decisión explícita del usuario ante la falta de mockup propio para esta
 * pestaña) — se omite el secundario si no hay.
 *
 * Issue #529: reutilizada también para el detalle de equipo del Dashboard
 * del Entrenador (vía `obtenerDetalleEquipoEntrenador`, que comprueba antes
 * que el equipo es suyo) con `personaId = null` — ninguna jugadora es "yo".
 */
export async function obtenerMiEquipoDeportista(
  equipoIds: string[],
  personaId: string | null,
  usuarioId: string
): Promise<MiEquipoDeportista | null> {
  if (equipoIds.length === 0) return null

  return conTransaccion(async (client) => {
    const equipoId = equipoIds[0]

    const { rows: equipoRows } = await client.query<{
      id: string
      nombre: string
      categoria: string | null
      genero: string | null
      tipo_liga: string | null
      escudo_url: string | null
      entrenador_principal_id: string | null
      entrenador_secundario_id: string | null
    }>(
      `select eq.id, eq.nombre, eq.categoria, eq.genero, eq.tipo_liga, c.escudo_url,
              eq.entrenador_principal_id, eq.entrenador_secundario_id
         from equipos eq
         join clubes c on c.id = eq.club_id
        where eq.id = $1`,
      [equipoId]
    )
    if (equipoRows.length === 0) return null
    const equipo = equipoRows[0]

    const { rows: competicionRows } = await client.query<{ grupo: string | null; proveedor_code: string; club_id_externo: string | null }>(
      `select c.grupo, pc.code as proveedor_code, o.configuracion->>'clubId' as club_id_externo
         from competiciones c
         join proveedores_competicion pc on pc.id = c.proveedor_id
         join equipos eq on eq.id = c.equipo_id
         left join temporada_organizadores o on o.temporada_id = eq.temporada_id and o.proveedor_id = c.proveedor_id
        where c.equipo_id = $1
        order by c.grupo nulls last
        limit 1`,
      [equipoId]
    )
    const competicion = competicionRows[0] ?? null

    const { rows: jugadoresRows } = await client.query<{
      id: string
      persona_id: string
      nombre: string
      dorsal_camiseta: number | null
      capitania: Capitania | null
      fecha_alta: string
    }>(
      `select ej.id, ej.persona_id, p.nombre, ej.dorsal_camiseta, ej.capitania, ej.fecha_alta
         from equipo_deportistas ej
         join personas p on p.id = ej.persona_id
        where ej.equipo_id = $1 and ej.fecha_baja is null
        order by ej.dorsal_camiseta nulls last, p.nombre`,
      [equipoId]
    )
    const idsEquipoDeportistas = jugadoresRows.map((j) => j.id)
    const { rows: posicionesRows } = idsEquipoDeportistas.length > 0
      ? await client.query<{ equipo_deportista_id: string; posicion: string; es_principal: boolean }>(
          'select equipo_deportista_id, posicion, es_principal from equipo_deportista_posiciones where equipo_deportista_id = any($1::uuid[])',
          [idsEquipoDeportistas]
        )
      : { rows: [] as { equipo_deportista_id: string; posicion: string; es_principal: boolean }[] }

    const jugadores: JugadorDeMiEquipo[] = jugadoresRows.map((j) => ({
      personaId: j.persona_id,
      nombre: j.nombre,
      dorsal: j.dorsal_camiseta,
      capitania: j.capitania,
      fechaAlta: j.fecha_alta,
      posiciones: posicionesRows
        .filter((p) => p.equipo_deportista_id === j.id)
        .map((p) => ({ posicion: p.posicion, esPrincipal: p.es_principal })),
      esYo: j.persona_id === personaId,
    }))

    const idsEntrenadores = [equipo.entrenador_principal_id, equipo.entrenador_secundario_id].filter(
      (id): id is string => id !== null
    )
    const { rows: entrenadoresRows } = idsEntrenadores.length > 0
      ? await client.query<{ id: string; nombre: string }>(
          `select u.id, p.nombre
             from usuarios u
             join personas p on p.id = u.persona_id
            where u.id = any($1::uuid[])`,
          [idsEntrenadores]
        )
      : { rows: [] as { id: string; nombre: string }[] }
    const nombreEntrenador = (id: string | null) => entrenadoresRows.find((e) => e.id === id)?.nombre ?? null

    const cuerpoTecnico: MiembroCuerpoTecnico[] = []
    const nombrePrincipal = nombreEntrenador(equipo.entrenador_principal_id)
    if (nombrePrincipal) cuerpoTecnico.push({ rol: 'principal', nombre: nombrePrincipal })
    const nombreSecundario = nombreEntrenador(equipo.entrenador_secundario_id)
    if (nombreSecundario) cuerpoTecnico.push({ rol: 'secundario', nombre: nombreSecundario })

    return {
      id: equipo.id,
      nombre: equipo.nombre,
      categoria: equipo.categoria,
      genero: equipo.genero,
      tipoLiga: equipo.tipo_liga,
      grupo: competicion?.grupo ?? null,
      escudoUrl: escudoDelClubPropio(competicion?.proveedor_code, competicion?.club_id_externo) ?? equipo.escudo_url,
      jugadores,
      cuerpoTecnico,
    }
  }, usuarioId)
}

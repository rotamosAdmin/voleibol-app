import { SQL_DERBI_CLAVE, derbisDeLasClaves } from '@/lib/competiciones/derbis'
import type { OcupacionPartido } from '@/lib/partidos/ocupacionPartido'
import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { construirFechaHora, sumarDias } from '@/lib/zonaHoraria'
import { zonaClubDe } from '@/lib/club'
import { etiquetaCompeticion } from '@/lib/competiciones/etiquetaCompeticion'
import { obtenerPartidosCalendarioPorIds, type PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { sqlCompeticionVigente } from '@/lib/competiciones/reglasCompeticion'
import { SQL_SIN_DESCANSO } from '@/lib/partidos/descanso'

export type PartidoAdmin = PartidoCalendarioDeportista & {
  /**
   * Grupo de competición, p. ej. "Federadas · infantil · femenino · 1ª
   * DIVISIÓN AUT. ZONAL · A" (`etiquetaCompeticion`). Sin competición
   * enlazada (partido manual), el texto libre `partidos.competicion`, o
   * `null` si tampoco hay.
   */
  competicionEtiqueta: string | null
  /** Mismo flag que `AgendaHoyEntrada.resultadoSincronizable` (issue #620), ver `puedeActualizarResultadoPartido`. */
  resultadoSincronizable: boolean
  /**
   * Responsable del partido (feature #636): el reasignado si lo hay, si no
   * el asignado — `coalesce(entrenador_real_id, entrenador_id)`, mismo
   * criterio que `/entrenador/partido`. `null` si no tiene.
   */
  entrenadorId: string | null
  entrenadorNombre: string | null
  /**
   * Feature #870: todos los demás encuentros de su jornada están finalizados
   * (sin contar el de «DESCANSA»). Habilita «Resultados jornada» en la fila de
   * un equipo que descansa, que nunca pasa a finalizado.
   */
  jornadaTerminada?: boolean
  /**
   * Feature #1089: clave del partido si es un derbi (dos equipos del club;
   * `derbisDeLasClaves`), igual en la fila de cada equipo; `null` si no lo es.
   * Las listas muestran una sola fila por clave y destacan también al rival.
   * Opcional: un `datos.json` de la web pública anterior no la trae.
   */
  derbiClave?: string | null
  /**
   * Feature #755: lo que `ModalPartido` necesita y el detalle no trae —
   * solo en Administración (`obtenerPartidosAdmin`); ni Entrenador ni la web
   * pública lo reciben.
   */
  edicion?: DatosEdicionPartido
}

/** Campos editables de un partido que `PartidoAdmin` no lleva ya (ver `PartidoEditable`). */
export type DatosEdicionPartido = {
  /** El asignado (`partidos.entrenador_id`), no el responsable tras una reasignación. */
  entrenadorAsignadoId: string | null
  /** Feature #841: pabellón completo o algunas canchas (`null` si es de visitante o aún no casó con un pabellón). */
  ocupacion: OcupacionPartido | null
  /** Texto libre `partidos.competicion`. */
  competicionLibre: string | null
  /** Feature #799: sets por partido de la competición (validación del resultado manual); `null` sin competición o sin número fijo. */
  setsPorPartido: number | null
}

/** `tipoLiga` (feature #1088): las opciones del filtro «Tipo de liga»; `null` si el equipo no tiene tipo. */
export type EquipoFiltroPartidos = { id: string; nombre: string; tipoLiga: string | null }

export type EntrenadorFiltroPartidos = { id: string; nombre: string }

/** `{ desde, hasta }`: días YYYY-MM-DD, ambos incluidos. `'temporada'`: todos los partidos de los equipos de la temporada activa. */
export type RangoPartidosAdmin = { desde: string; hasta: string } | 'temporada'

type ResultadoPartidosAdmin = {
  partidos: PartidoAdmin[]
  /** Equipos de la temporada activa más los de cualquier partido devuelto, por nombre — opciones del filtro "Equipo". */
  equipos: EquipoFiltroPartidos[]
  /** Responsables de algún partido de la temporada activa o del intervalo, por nombre — opciones del filtro "Entrenador" (feature #636). */
  entrenadores: EntrenadorFiltroPartidos[]
  temporada: { id: string; nombre: string } | null
  error: string | null
}

type FilaPartido = {
  id: string
  competicion_libre: string | null
  competicion_nombre: string | null
  competicion_categoria: string | null
  competicion_genero: string | null
  competicion_division: string | null
  competicion_grupo: string | null
  competicion_tipo: string | null
  tiene_competicion: boolean
  resultado_sincronizable: boolean
  jornada_terminada: boolean
  derbi_clave: string | null
  entrenador_id: string | null
  entrenador_nombre: string | null
  entrenador_asignado_id: string | null
  es_local: boolean
  cancha_id: string | null
  pabellon_id: string | null
  canchas_elegidas: string[]
  sets_por_partido: number | null
}

/**
 * Partidos de todos los equipos del club en un intervalo, para la pantalla
 * de Partidos de Administración (feature #632). Solo quien tiene
 * `gestionarDeportivo` (admin, director técnico).
 *
 * Elige los partidos del intervalo y les añade el grupo de competición y si
 * su resultado es sincronizable. El resto de datos de cada partido llegan de
 * `obtenerPartidosCalendarioPorIds`, la misma consulta que el calendario de
 * Deportista y "Hoy en el club" (#615), para poder abrir
 * `DetalleProximoPartidoModal`/`DetallePartidoJugadoModal` tal cual.
 * Ordenados por fecha ascendente. Feature #636: con el entrenador
 * responsable de cada partido y las opciones del filtro de entrenador.
 * Feature #755: con `edicion`, para «Gestionar partido».
 */
export async function obtenerPartidosAdmin(usuarioId: string | null | undefined, rango: RangoPartidosAdmin): Promise<ResultadoPartidosAdmin> {
  if (!usuarioId) return { ...SIN_PARTIDOS }

  return conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) {
      return { ...SIN_PARTIDOS, error: 'Solo un administrador puede ver esto' }
    }
    return consultarPartidos(client, usuarioId, rango, null)
  }, usuarioId)
}

/**
 * Feature #704 (épica #703): los mismos datos que `obtenerPartidosAdmin`,
 * pero solo de los partidos en los que puede entrar el entrenador — los de
 * los equipos que entrena (principal o segundo) y los que tiene asignados o
 * lleva por reasignación, el mismo criterio que
 * `app/entrenador/partido/[id]/page.tsx`. Las opciones del filtro "Equipo"
 * son sus equipos de la temporada activa más los de esos partidos.
 */
export async function obtenerPartidosEntrenador(usuarioId: string | null | undefined, rango: RangoPartidosAdmin): Promise<ResultadoPartidosAdmin> {
  if (!usuarioId) return { ...SIN_PARTIDOS }
  return conTransaccion((client) => consultarPartidos(client, usuarioId, rango, usuarioId), usuarioId)
}

function ocupacionDeFila(fila: FilaPartido): OcupacionPartido | null {
  if (!fila.es_local || !fila.pabellon_id) return null
  if (fila.cancha_id) return { pabellonId: fila.pabellon_id, canchaIds: [fila.cancha_id] }
  return { pabellonId: fila.pabellon_id, canchaIds: fila.canchas_elegidas.length > 0 ? fila.canchas_elegidas : null }
}

const SIN_PARTIDOS: ResultadoPartidosAdmin = { partidos: [], equipos: [], entrenadores: [], temporada: null, error: null }

/** `entrenadorId`: acota a los partidos de ese entrenador (ver `obtenerPartidosEntrenador`); `null`, todos los del club. */
async function consultarPartidos(
  client: PoolClient,
  usuarioId: string,
  rango: RangoPartidosAdmin,
  entrenadorId: string | null
): Promise<ResultadoPartidosAdmin> {
  const { rows: temporadas } = await client.query<{ id: string; nombre: string }>(
    'select id, nombre from temporadas where id = temporada_activa_id()'
  )
  const temporada = temporadas[0] ?? null

  if (rango === 'temporada' && !temporada) return { ...SIN_PARTIDOS }

  const zona = await zonaClubDe(client)
  const [condicionRango, parametros]: [string, string[]] =
    rango === 'temporada'
      ? ['eq.temporada_id = $1', [temporada!.id]]
      : ['e.fecha_hora >= $1 and e.fecha_hora < $2', [construirFechaHora(zona, rango.desde, '00:00'), construirFechaHora(zona, sumarDias(rango.hasta, 1), '00:00')]]

  let condicion = condicionRango
  if (entrenadorId) {
    parametros.push(entrenadorId)
    const n = `$${parametros.length}`
    condicion += ` and (p.entrenador_id = ${n} or p.entrenador_real_id = ${n} or eq.entrenador_principal_id = ${n} or eq.entrenador_secundario_id = ${n})`
  }

  const { rows: filas } = await client.query<FilaPartido>(
    `select
       p.id,
       p.competicion as competicion_libre,
       c.nombre as competicion_nombre, c.categoria as competicion_categoria, c.genero as competicion_genero,
       c.division as competicion_division, c.grupo as competicion_grupo, c.tipo_competicion as competicion_tipo,
       c.id is not null as tiene_competicion,
       coalesce(p.origen = 'sincronizado' and pc.activo and pc.adaptador <> 'manual' and ${sqlCompeticionVigente('c')}, false) as resultado_sincronizable,
       (p.competicion_id is not null and p.jornada is not null
         and exists (select 1 from partidos_competicion pcm where pcm.competicion_id = p.competicion_id and pcm.jornada = p.jornada and ${SQL_SIN_DESCANSO})
         and not exists (select 1 from partidos_competicion pcm where pcm.competicion_id = p.competicion_id and pcm.jornada = p.jornada and ${SQL_SIN_DESCANSO} and pcm.estado <> 'finalizado')
       ) as jornada_terminada,
       ${SQL_DERBI_CLAVE},
       coalesce(p.entrenador_real_id, p.entrenador_id) as entrenador_id,
       per.nombre as entrenador_nombre,
       p.entrenador_id as entrenador_asignado_id,
       p.es_local,
       e.cancha_id,
       pabellon_efectivo(e.cancha_id, e.pabellon_id) as pabellon_id,
       array(select ec.cancha_id from evento_canchas ec where ec.evento_id = e.id) as canchas_elegidas,
       c.sets_por_partido
     from partidos p
     join eventos e on e.id = p.evento_id
     join equipos eq on eq.id = e.equipo_id
     left join competiciones c on c.id = p.competicion_id
     left join proveedores_competicion pc on pc.id = c.proveedor_id
     left join usuarios u on u.id = coalesce(p.entrenador_real_id, p.entrenador_id)
     left join personas per on per.id = u.persona_id
     where ${condicion}`,
    parametros
  )

  // Feature #1089: las dos filas de un derbi llegan a la pantalla, que muestra una sola
  // después de filtrar (con «Equipo» elegido se ve desde ese equipo).
  const derbis = await derbisDeLasClaves(client, filas.map((f) => f.derbi_clave))
  const detalles = await obtenerPartidosCalendarioPorIds(client, filas.map((r) => r.id), usuarioId)
  const filaPorId = new Map(filas.map((r) => [r.id, r]))

  const partidos: PartidoAdmin[] = detalles.map((detalle) => {
    const fila = filaPorId.get(detalle.id)!
    return {
      ...detalle,
      competicionEtiqueta: fila.tiene_competicion
        ? etiquetaCompeticion({
            nombre: fila.competicion_nombre,
            categoria: fila.competicion_categoria,
            genero: fila.competicion_genero,
            division: fila.competicion_division,
            grupo: fila.competicion_grupo,
            tipoCompeticion: fila.competicion_tipo,
          })
        : fila.competicion_libre || null,
      resultadoSincronizable: fila.resultado_sincronizable,
      jornadaTerminada: fila.jornada_terminada,
      derbiClave: fila.derbi_clave && derbis.has(fila.derbi_clave) ? fila.derbi_clave : null,
      entrenadorId: fila.entrenador_id,
      entrenadorNombre: fila.entrenador_id ? fila.entrenador_nombre : null,
      ...(entrenadorId
        ? {}
        : {
            edicion: {
              entrenadorAsignadoId: fila.entrenador_asignado_id,
              ocupacion: ocupacionDeFila(fila),
              competicionLibre: fila.competicion_libre,
              setsPorPartido: fila.sets_por_partido,
            },
          }),
    }
  })

  const { rows: equiposTemporada } = temporada
    ? await client.query<EquipoFiltroPartidos>(
        entrenadorId
          ? 'select id, nombre, tipo_liga as "tipoLiga" from equipos where temporada_id = $1 and (entrenador_principal_id = $2 or entrenador_secundario_id = $2)'
          : 'select id, nombre, tipo_liga as "tipoLiga" from equipos where temporada_id = $1',
        entrenadorId ? [temporada.id, entrenadorId] : [temporada.id]
      )
    : { rows: [] as EquipoFiltroPartidos[] }

  const equipos = new Map(equiposTemporada.map((e) => [e.id, { nombre: e.nombre, tipoLiga: e.tipoLiga }]))
  for (const p of partidos) equipos.set(p.equipoId, { nombre: p.equipoNombre, tipoLiga: p.tipoLiga ?? null })

  // Los responsables de toda la temporada, no solo del intervalo: así un
  // entrenador elegido en el filtro sigue en la lista al cambiar de semana.
  // Solo los usa Administración (el entrenador no tiene ese filtro).
  const { rows: entrenadoresTemporada } =
    temporada && !entrenadorId
      ? await client.query<EntrenadorFiltroPartidos>(
          `select distinct u.id, per.nombre
             from partidos p
             join eventos e on e.id = p.evento_id
             join equipos eq on eq.id = e.equipo_id
             join usuarios u on u.id = coalesce(p.entrenador_real_id, p.entrenador_id)
             join personas per on per.id = u.persona_id
            where eq.temporada_id = $1`,
          [temporada.id]
        )
      : { rows: [] as EntrenadorFiltroPartidos[] }

  const entrenadores = new Map(entrenadoresTemporada.map((e) => [e.id, e.nombre]))
  if (!entrenadorId) for (const p of partidos) if (p.entrenadorId && p.entrenadorNombre) entrenadores.set(p.entrenadorId, p.entrenadorNombre)

  const porNombre = (a: { nombre: string }, b: { nombre: string }) => a.nombre.localeCompare(b.nombre, 'es')

  return {
    partidos,
    equipos: [...equipos].map(([id, equipo]) => ({ id, ...equipo })).sort(porNombre),
    entrenadores: [...entrenadores].map(([id, nombre]) => ({ id, nombre })).sort(porNombre),
    temporada,
    error: null,
  }
}

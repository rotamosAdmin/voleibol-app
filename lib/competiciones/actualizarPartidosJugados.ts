import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { alertaActiva } from '@/lib/operaciones/configuracionAlertas'
import { sincronizarFilas, sqlGrupoSincronizacion, type FilaCompeticionActiva } from './sincronizarCompeticionesActivas'
import { sqlCompeticionVigente } from './reglasCompeticion'

/** Minutos desde el comienzo del partido en que se busca su resultado (feature #601). */
export const INTENTOS_MINUTOS = [120, 150, 180] as const

const ULTIMO_INTENTO_MINUTOS = INTENTOS_MINUTOS[INTENTOS_MINUTOS.length - 1]

/**
 * Pasado este plazo desde el comienzo, un partido ya no se reintenta solo
 * (p. ej. la primera vez que se active el cron, o tras días sin él): lo
 * cubren «Actualizar resultado» y la actualización masiva de competiciones.
 */
const HORAS_VENTANA = 24

// Marcador fijo al principio de la descripción: mismo criterio que
// actaIrregular.ts (no hay columna de "subtipo" de alerta). Cambiarlo
// rompería la idempotencia de las alertas ya creadas.
const MARCADOR = 'Partido sin resultado tras la actualización automática'
const AREA_RESPONSABLE = 'Administración'

export type ResultadoActualizacionPartidos = {
  sincronizadas: number
  errores: number
  /** Ids de las alertas creadas en esta ejecución. */
  alertas: string[]
}

/**
 * Partido sincronizado que espera resultado: competición de proveedor real
 * y activo, temporada abierta y competición vigente (mismas condiciones que
 * `sincronizarCompeticionesActivas`; las de Clupik se sincronizan una vez
 * al día y no generan alerta, feature #1062), ni finalizado ni cancelado ni
 * aplazado, con fecha y hora ya programadas y empezado hace entre
 * `INTENTOS_MINUTOS[0]` minutos y `HORAS_VENTANA` horas. Alias: `p`
 * (partidos), `e` (eventos), `c` (competiciones).
 */
const SQL_PARTIDOS_PENDIENTES = `
  from partidos p
  join eventos e on e.id = p.evento_id
  join competiciones c on c.id = p.competicion_id
  join proveedores_competicion pc on pc.id = c.proveedor_id
  join equipos eq on eq.id = c.equipo_id
  join temporadas t on t.id = eq.temporada_id
 where p.origen = 'sincronizado'
   and p.estado not in ('finalizado', 'cancelado', 'aplazado')
   and not p.fecha_por_confirmar
   and pc.activo = true
   and pc.adaptador <> 'manual'
   and ${sqlGrupoSincronizacion('general')}
   and t.cerrada = false
   and ${sqlCompeticionVigente('c')}
   and e.fecha_hora <= now() - make_interval(mins => ${INTENTOS_MINUTOS[0]})
   and e.fecha_hora > now() - make_interval(hours => ${HORAS_VENTANA})`

/** ¿Se ha sincronizado la competición `c` (por cualquier vía, con éxito o error) desde `minutos` después del comienzo del partido? */
function sqlSincronizadaDesde(minutos: string): string {
  return `exists (
    select 1 from historial_sincronizaciones_competicion h
     where h.competicion_id = c.id
       and h.creado_en >= e.fecha_hora + make_interval(mins => ${minutos})
  )`
}

/**
 * Feature #601: actualización automática del resultado de los partidos ya
 * jugados, pensada para un cron cada ~10 minutos
 * (`app/api/actualizar-partidos-jugados/route.ts`). Camino de sistema, sin
 * sesión, como `sincronizarCompeticionesActivas`.
 *
 * 1. Para cada partido pendiente, el intento que le toca es el último de
 *    `INTENTOS_MINUTOS` ya vencido (si el cron se retrasa no se encadenan
 *    varios). Está hecho si su competición se ha sincronizado después de
 *    ese momento por cualquier vía — una actualización manual cuenta. Si no,
 *    se sincroniza la competición: una sola vez aunque tenga varios partidos
 *    pendientes, y un fallo no impide sincronizar las demás.
 * 2. Después, cada partido que sigue sin finalizar tras el último intento
 *    deja una alerta en Operaciones para que el administrador lo actualice
 *    a mano. Una por partido, abierta o resuelta (como el acta irregular).
 */
export async function actualizarPartidosJugados(): Promise<ResultadoActualizacionPartidos> {
  const { rows } = await conTransaccionSistema((client) =>
    client.query<FilaCompeticionActiva>(
      `select distinct c.id, pc.adaptador
         ${SQL_PARTIDOS_PENDIENTES}
         and not ${sqlSincronizadaDesde(
           `(select max(m) from unnest($1::int[]) m where e.fecha_hora + make_interval(mins => m) <= now())`
         )}`,
      [INTENTOS_MINUTOS]
    )
  )

  const resultados = await sincronizarFilas(rows)
  const alertas = await crearAlertasPartidoSinResultado()

  return {
    sincronizadas: resultados.length,
    errores: resultados.filter((r) => !r.resultado.ok).length,
    alertas,
  }
}

async function crearAlertasPartidoSinResultado(): Promise<string[]> {
  return conTransaccionSistema(async (client) => {
    if (!(await alertaActiva(client, 'partido_sin_resultado'))) return []

    const { rows } = await client.query<{ id: string }>(
      `insert into operaciones (tipo, area_responsable, descripcion, equipo_id, partido_id)
       select 'alerta', $1,
              $2 || ': '
                || case when p.es_local then eq.nombre || ' - ' || p.rival else p.rival || ' - ' || eq.nombre end || ', '
                || to_char(e.fecha_hora at time zone zona_horaria_club(), 'DD/MM/YYYY HH24:MI'),
              e.equipo_id, p.id
         ${SQL_PARTIDOS_PENDIENTES}
         and ${sqlSincronizadaDesde(String(ULTIMO_INTENTO_MINUTOS))}
         and not exists (
           select 1 from operaciones o
            where o.tipo = 'alerta' and o.partido_id = p.id and o.descripcion like $2 || '%'
         )
       returning id`,
      [AREA_RESPONSABLE, MARCADOR]
    )
    return rows.map((r) => r.id)
  })
}

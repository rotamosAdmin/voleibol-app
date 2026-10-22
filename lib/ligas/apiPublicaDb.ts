import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { obtenerPabellonesLiga, obtenerParticipantes } from './edicionLiga'
import { obtenerJornadas } from './jornadasLigaDb'
import { obtenerClasificacionEdicion } from './clasificacionDb'
import { obtenerPartidosLiga } from './partidosLigaVista'
import {
  serializarClasificacion,
  serializarJornadas,
  serializarResultados,
  type EntradaEdicion,
  type EntradaEquipo,
  type EntradaJornada,
  type RespuestaClasificacion,
  type RespuestaJornadas,
  type RespuestaResultados,
} from './apiPublica'

/**
 * Lecturas de la API pública de liga (feature #834). Sin sesión: corren como
 * sistema (`conTransaccionSistema`) y solo leen. Devuelven `null` si la
 * liga o la edición no existen. La edición se identifica por la liga
 * (`proveedores_competicion.id`) y la temporada (`temporadas.id`), igual que
 * la pantalla `/admin/ligas/[ligaId]/[temporadaId]`.
 */

export type TipoDatosLiga = 'jornadas' | 'resultados' | 'clasificacion'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function esUuid(valor: string): boolean {
  return UUID.test(valor)
}

type FilaEdicion = {
  id: string
  liga_id: string
  liga_nombre: string
  temporada_id: string
  temporada_nombre: string
  sets_partido: number
  puntos_set: number
  puntos_set_decisivo: number
  diferencia_minima: number
  duracion_partido_min: number
}

export async function obtenerDatosPublicosLiga(
  tipo: 'jornadas',
  ligaId: string,
  temporadaId: string
): Promise<RespuestaJornadas | null>
export async function obtenerDatosPublicosLiga(
  tipo: 'resultados',
  ligaId: string,
  temporadaId: string
): Promise<RespuestaResultados | null>
export async function obtenerDatosPublicosLiga(
  tipo: 'clasificacion',
  ligaId: string,
  temporadaId: string
): Promise<RespuestaClasificacion | null>
export async function obtenerDatosPublicosLiga(
  tipo: TipoDatosLiga,
  ligaId: string,
  temporadaId: string
): Promise<RespuestaJornadas | RespuestaResultados | RespuestaClasificacion | null> {
  if (!esUuid(ligaId) || !esUuid(temporadaId)) return null

  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<FilaEdicion>(
      `select e.id, e.proveedor_id as liga_id, p.nombre as liga_nombre, e.temporada_id, t.nombre as temporada_nombre,
              e.sets_partido, e.puntos_set, e.puntos_set_decisivo, e.diferencia_minima, e.duracion_partido_min
         from liga_ediciones e
         join proveedores_competicion p on p.id = e.proveedor_id and p.tipo = 'liga'
         join temporadas t on t.id = e.temporada_id
        where e.proveedor_id = $1 and e.temporada_id = $2`,
      [ligaId, temporadaId]
    )
    const fila = rows[0]
    if (!fila) return null

    const edicion: EntradaEdicion = {
      ligaId: fila.liga_id,
      ligaNombre: fila.liga_nombre,
      temporadaId: fila.temporada_id,
      temporadaNombre: fila.temporada_nombre,
      setsPartido: fila.sets_partido,
      puntosSet: fila.puntos_set,
      puntosSetDecisivo: fila.puntos_set_decisivo,
      diferenciaMinima: fila.diferencia_minima,
      duracionPartidoMin: fila.duracion_partido_min,
    }
    const participantes = await obtenerParticipantes(client, fila.id)
    const equipos: EntradaEquipo[] = participantes.map((p) => ({ id: p.id, nombre: p.nombre, clubNombre: p.clubNombre }))

    if (tipo === 'clasificacion') {
      const { filas } = await obtenerClasificacionEdicion(client, fila.id)
      return serializarClasificacion(edicion, filas, equipos)
    }

    // En secuencia: un mismo cliente de pg no admite consultas concurrentes.
    const jornadas = await obtenerJornadas(client, fila.id)
    const pabellones = await obtenerPabellonesLiga(client, fila.id)
    const partidos = await obtenerPartidosLiga(client, fila.id)
    const direccionDe = new Map(pabellones.map((p) => [p.id, p.direccion]))
    const marcadorDe = new Map(partidos.map((p) => [p.id, p]))

    const entradas: EntradaJornada[] = jornadas.map((j) => ({
      numero: j.numero,
      fecha: j.fecha,
      pabellonNombre: j.pabellonNombre,
      pabellonDireccion: direccionDe.get(j.ligaPabellonId) ?? null,
      partidos: j.partidos.map((p) => {
        const vista = marcadorDe.get(p.id)
        return {
          id: p.id,
          localId: p.localId,
          visitanteId: p.visitanteId,
          hora: p.hora,
          cancha: j.canchas[p.cancha - 1] ?? '',
          estado: p.estado,
          setsLocal: vista?.setsLocal ?? null,
          setsVisitante: vista?.setsVisitante ?? null,
          sets: vista?.sets ?? [],
        }
      }),
    }))

    return tipo === 'jornadas'
      ? serializarJornadas(edicion, entradas, equipos)
      : serializarResultados(edicion, entradas, equipos)
  })
}

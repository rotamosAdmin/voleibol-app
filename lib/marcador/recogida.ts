import 'server-only'
import { datosSeguros } from '@/lib/actions/erroresBD'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { consultarPartidoMarcador, type EstadoMarcador, type RespuestaMarcador } from './cliente'
import { leerDetalleMarcador } from './detalle'
import { marcadorDisponible } from './disponible'
import type { EstadoMarcadorPartido } from './plazos'

/**
 * La recogida del resultado y la cronología de un partido anotado (feature
 * #1110), que el marcador borra a los 30 días. Se guarda lo que haya en cada
 * consulta, así que un final que se deshace o se corrige se pone al día; a las
 * 24 horas del partido se cierra y se borra la clave de edición.
 */

/** Como mucho una consulta al marcador por partido en este tiempo, la pida quien la pida. */
export const SEGUNDOS_ENTRE_CONSULTAS = 30

/** Partidos por ejecución de una tarea: cada consulta puede tardar hasta 5 segundos. */
const MAXIMO_POR_TAREA = 40

export type PartidoPorConsultar = {
  id: string
  marcador_id: string
  clave_edicion: string
  estado: EstadoMarcadorPartido
  /** Han pasado 24 horas: se guarda lo que haya y se deja de preguntar. */
  cerrar: boolean
  /** Han pasado 30 días: el marcador ya no lo tiene. */
  caducado: boolean
}

const ESTADO_SEGUN_MARCADOR: Record<EstadoMarcador['status'], EstadoMarcadorPartido> = {
  pending: 'sin_empezar',
  playing: 'en_juego',
  finished: 'terminado',
}

const SQL_CERRAR = 'recogido_en = now(), clave_edicion = null'

/** Pregunta al marcador y guarda la respuesta. Devuelve el estado en que queda y si el marcador ha contestado. */
export async function consultarYGuardar(fila: PartidoPorConsultar): Promise<{ estado: EstadoMarcadorPartido; contesta: boolean }> {
  const respuesta = await consultarPartidoMarcador(fila.marcador_id, fila.clave_edicion)
  const estado = await guardarRespuesta(fila, respuesta)
  return { estado, contesta: respuesta.ok || respuesta.motivo === 'rechazado' || respuesta.motivo === 'error' }
}

async function guardarRespuesta(fila: PartidoPorConsultar, respuesta: RespuestaMarcador<EstadoMarcador>): Promise<EstadoMarcadorPartido> {
  const nuevo = respuesta.ok ? ESTADO_SEGUN_MARCADOR[respuesta.datos.status] : undefined

  if (!respuesta.ok || !nuevo) {
    // El marcador ya no lo tiene (borrado): se puede volver a empezar, salvo que ya hubiera terminado.
    const borrado = !respuesta.ok && respuesta.motivo === 'rechazado' && fila.estado !== 'terminado'
    const estado = borrado ? 'sin_empezar' : fila.estado
    if (fila.caducado) await cerrarSinRespuesta(fila.id)
    else if (borrado) await conTransaccionSistema((client) => client.query('update marcadores_partido set estado = $2 where id = $1', [fila.id, estado]))
    return estado
  }

  if (nuevo === 'sin_empezar') {
    if (fila.cerrar) await cerrarSinRespuesta(fila.id)
    else
      await conTransaccionSistema((client) =>
        client.query('update marcadores_partido set estado = $2, sets_local = null, sets_visitante = null where id = $1', [fila.id, nuevo])
      )
    return nuevo
  }

  const { updatedAt } = respuesta.datos
  const cambioEn = typeof updatedAt === 'string' && !Number.isNaN(Date.parse(updatedAt)) ? updatedAt : null
  const detalle = leerDetalleMarcador(respuesta.datos)
  if (!detalle) {
    console.error('marcador: detalle no válido')
    if (fila.caducado) {
      await cerrarSinRespuesta(fila.id)
      return fila.estado
    }
  }

  await conTransaccionSistema(async (client) => {
    if (!detalle) {
      // Se sabe cómo va, pero no el resultado: se seguirá preguntando.
      await client.query(
        'update marcadores_partido set estado = $2, ultimo_cambio_en = coalesce($3, ultimo_cambio_en), sets_local = null, sets_visitante = null where id = $1',
        [fila.id, nuevo, cambioEn]
      )
      return
    }
    const terminado = nuevo === 'terminado'
    await client.query(
      `update marcadores_partido
          set estado = $2, ultimo_cambio_en = coalesce($3, ultimo_cambio_en), sets_local = $4, sets_visitante = $5,
              puntos_sets = $6, inicio = $7, cronologia = $8${fila.cerrar ? `, ${SQL_CERRAR}` : ''}
        where id = $1`,
      [
        fila.id,
        nuevo,
        cambioEn,
        terminado ? detalle.setsLocal : null,
        terminado ? detalle.setsVisitante : null,
        JSON.stringify(detalle.puntosSets),
        detalle.inicio && JSON.stringify(detalle.inicio),
        JSON.stringify(detalle.cronologia),
      ]
    )
  })
  return nuevo
}

/** Ya no hay más que recoger: se conserva lo guardado, si hay algo. */
async function cerrarSinRespuesta(id: string): Promise<void> {
  await conTransaccionSistema(async (client) => {
    await client.query('delete from marcadores_partido where id = $1 and cronologia is null', [id])
    await client.query(`update marcadores_partido set ${SQL_CERRAR} where id = $1 and recogido_en is null`, [id])
  })
}

/**
 * Pregunta por los partidos anotados que siguen sin recoger: los de
 * `partidoIds` (una pantalla que los enseña) o, sin ellos, todos. Uno
 * terminado solo se vuelve a mirar al cerrarlo. Quien llama con ids ha
 * comprobado antes la sesión.
 */
export async function recogerMarcadores(partidoIds: string[] | null = null): Promise<void> {
  // La hora se apunta antes de preguntar: de varias personas a la vez, solo pregunta una.
  const filas = await conTransaccionSistema(
    async (client) =>
      (
        await client.query<PartidoPorConsultar>(
          `with pendientes as (
             select m.id, e.fecha_hora
               from marcadores_partido m
               join partidos p on p.id = m.partido_id
               join eventos e on e.id = p.evento_id
              where m.codigo is not null and m.recogido_en is null
                and e.fecha_hora <= now() + interval '1 hour'
                and (m.estado <> 'terminado' or e.fecha_hora <= now() - interval '24 hours')
                and (m.consultado_en is null or m.consultado_en < now() - make_interval(secs => $2))
                and ($1::uuid[] is null or m.partido_id = any($1) or m.partido_derbi_id = any($1))
              order by e.fecha_hora
              limit $3
                for update of m skip locked
           )
           update marcadores_partido m set consultado_en = now()
             from pendientes
            where m.id = pendientes.id
           returning m.id, m.marcador_id, m.clave_edicion, m.estado,
                     pendientes.fecha_hora <= now() - interval '24 hours' as cerrar,
                     pendientes.fecha_hora <= now() - interval '30 days' as caducado`,
          [partidoIds, SEGUNDOS_ENTRE_CONSULTAS, MAXIMO_POR_TAREA]
        )
      ).rows
  )
  // De uno en uno, y si el marcador no contesta se deja para la próxima vez;
  // los caducados se cierran igualmente, no dependen de su respuesta.
  let contesta = true
  for (const fila of filas) {
    if (!contesta) {
      if (fila.caducado) await cerrarSinRespuesta(fila.id)
      continue
    }
    contesta = (await consultarYGuardar(fila)).contesta
  }
}

/** La recogida desde las tareas programadas. No falla nunca: la tarea que la lanza tiene su propio trabajo. */
export async function recogerMarcadoresPendientes(): Promise<void> {
  try {
    if (await marcadorDisponible()) await recogerMarcadores()
  } catch (error) {
    console.error('marcador: recogida', datosSeguros(error))
  }
}

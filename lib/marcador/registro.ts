import 'server-only'
import { randomBytes, randomUUID } from 'node:crypto'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import {
  consultarPartidoMarcador,
  crearPartidoMarcador,
  type EnlacesMarcador,
  type EstadoMarcador,
  type NuevoPartidoMarcador,
  type RespuestaMarcador,
} from './cliente'
import { configuracionMarcador } from './configuracion'
import type { EstadoMarcadorPartido } from './plazos'

/**
 * `marcadores_partido` (feature #1109): el partido del marcador con el que se
 * anota uno del club. Todo por el camino de sistema: la clave de edición no
 * sale de este fichero más que hacia el marcador. Quien lo llama ha comprobado
 * antes el permiso (`relacion_marcador_partido()`).
 */

/** Como mucho una consulta al marcador por partido en este tiempo, la pida quien la pida. */
export const SEGUNDOS_ENTRE_CONSULTAS = 30

/** Lo que se puede enseñar del marcador de un partido: nunca la clave. */
export type MarcadorGuardado = { estado: EstadoMarcadorPartido; enlaceSeguir: string | null }

const ESTADO_SEGUN_MARCADOR: Record<EstadoMarcador['status'], EstadoMarcadorPartido> = {
  pending: 'sin_empezar',
  playing: 'en_juego',
  finished: 'terminado',
}

/** El marcador de un partido (de cualquiera de sus filas, si es un derbi), preguntando antes cómo va si toca. */
export async function obtenerMarcadorGuardado(partidoIds: string[]): Promise<MarcadorGuardado | null> {
  const { guardado, consultar } = await conTransaccionSistema(async (client) => {
    // La hora se apunta antes de preguntar: de varias personas a la vez, solo pregunta una.
    const { rows: pendientes } = await client.query<{ id: string; marcador_id: string; clave_edicion: string }>(
      `update marcadores_partido set consultado_en = now()
        where partido_id = any($1::uuid[]) and codigo is not null
          and (consultado_en is null or consultado_en < now() - make_interval(secs => $2))
        returning id, marcador_id, clave_edicion`,
      [partidoIds, SEGUNDOS_ENTRE_CONSULTAS]
    )
    const { rows } = await client.query<MarcadorGuardado>(
      `select estado, enlace_seguir as "enlaceSeguir" from marcadores_partido where partido_id = any($1::uuid[]) order by partido_id limit 1`,
      [partidoIds]
    )
    return { guardado: rows[0] ?? null, consultar: pendientes[0] ?? null }
  })
  if (!guardado || !consultar) return guardado

  const respuesta = await consultarPartidoMarcador(consultar.marcador_id, consultar.clave_edicion)
  const cambio = cambioSegunRespuesta(respuesta)
  if (!cambio) return guardado
  await conTransaccionSistema((client) =>
    client.query('update marcadores_partido set estado = $2, ultimo_cambio_en = coalesce($3, ultimo_cambio_en) where id = $1', [
      consultar.id,
      cambio.estado,
      cambio.ultimoCambioEn,
    ])
  )
  return { ...guardado, estado: cambio.estado }
}

/** Sin respuesta, se queda lo último que se supo. */
function cambioSegunRespuesta(respuesta: RespuestaMarcador<EstadoMarcador>): { estado: EstadoMarcadorPartido; ultimoCambioEn: string | null } | null {
  if (!respuesta.ok) {
    // El marcador ya no lo tiene (borrado): se puede volver a empezar.
    return respuesta.motivo === 'rechazado' ? { estado: 'sin_empezar', ultimoCambioEn: null } : null
  }
  const estado = ESTADO_SEGUN_MARCADOR[respuesta.datos.status]
  if (!estado) return null
  const { updatedAt } = respuesta.datos
  return { estado, ultimoCambioEn: typeof updatedAt === 'string' && !Number.isNaN(Date.parse(updatedAt)) ? updatedAt : null }
}

/**
 * El partido del marcador para anotar. La fila se guarda antes de llamar, así
 * que dos personas a la vez, o una respuesta perdida, acaban en el mismo:
 * repetir la petición con el mismo id y la misma clave devuelve sus enlaces.
 */
export async function abrirMarcador(
  partidoIds: string[],
  datos: Omit<NuevoPartidoMarcador, 'id'>
): Promise<RespuestaMarcador<EnlacesMarcador>> {
  const fila = await conTransaccionSistema(async (client) => {
    const leer = async () =>
      (
        await client.query<{ id: string; marcador_id: string; clave_edicion: string }>(
          'select id, marcador_id, clave_edicion from marcadores_partido where partido_id = any($1::uuid[]) order by partido_id limit 1',
          [partidoIds]
        )
      ).rows[0]
    const existente = await leer()
    if (existente) return existente
    await client.query(
      `insert into marcadores_partido (partido_id, marcador_id, clave_edicion) values ($1, $2, $3)
       on conflict (partido_id) do nothing`,
      [partidoIds[0], randomUUID(), randomBytes(16).toString('base64url')]
    )
    return leer()
  })

  const respuesta = await crearPartidoMarcador({ id: fila.marcador_id, ...datos }, fila.clave_edicion)
  if (!respuesta.ok) return respuesta
  const { code, editUrl, followUrl } = respuesta.datos
  if (typeof code !== 'string' || !esEnlaceDelMarcador(editUrl) || !esEnlaceDelMarcador(followUrl)) {
    console.error('marcador: enlaces no válidos')
    return { ok: false, motivo: 'error' }
  }

  await conTransaccionSistema((client) =>
    client.query(
      `update marcadores_partido set codigo = $2, enlace_seguir = $3
        where id = $1 and (codigo, enlace_seguir) is distinct from ($2, $3)`,
      [fila.id, code, followUrl]
    )
  )
  return respuesta
}

/** Los enlaces acaban en el navegador: solo `https`, o la propia máquina en desarrollo. */
function esEnlaceDelMarcador(enlace: unknown): boolean {
  if (typeof enlace !== 'string' || !URL.canParse(enlace)) return false
  const { protocol, origin } = new URL(enlace)
  return protocol === 'https:' || origin === configuracionMarcador()?.url
}

import 'server-only'
import { randomBytes, randomUUID } from 'node:crypto'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { crearPartidoMarcador, type EnlacesMarcador, type NuevoPartidoMarcador, type RespuestaMarcador } from './cliente'
import { configuracionMarcador } from './configuracion'
import type { EstadoMarcadorPartido } from './plazos'
import { consultarYGuardar, SEGUNDOS_ENTRE_CONSULTAS, type PartidoPorConsultar } from './recogida'

/**
 * `marcadores_partido` (feature #1109): el partido del marcador con el que se
 * anota uno del club. Todo por el camino de sistema: la clave de edición no
 * sale de aquí ni de `recogida.ts` más que hacia el marcador. Quien lo llama ha comprobado
 * antes el permiso (`relacion_marcador_partido()`).
 */

/** Lo que se puede enseñar del marcador de un partido: nunca la clave. */
export type MarcadorGuardado = {
  estado: EstadoMarcadorPartido
  enlaceSeguir: string | null
  /** Lo estaban anotando y esta consulta ha visto que ha terminado. */
  recienTerminado: boolean
}

/** El marcador de un partido (de cualquiera de sus filas, si es un derbi), preguntando antes cómo va si toca. */
export async function obtenerMarcadorGuardado(partidoIds: string[]): Promise<MarcadorGuardado | null> {
  const { guardado, consultar } = await conTransaccionSistema(async (client) => {
    // La hora se apunta antes de preguntar: de varias personas a la vez, solo pregunta una.
    const { rows: pendientes } = await client.query<PartidoPorConsultar>(
      `update marcadores_partido set consultado_en = now()
        where partido_id = any($1::uuid[]) and codigo is not null and recogido_en is null
          and (consultado_en is null or consultado_en < now() - make_interval(secs => $2))
        returning id, marcador_id, clave_edicion, estado, false as cerrar, false as caducado`,
      [partidoIds, SEGUNDOS_ENTRE_CONSULTAS]
    )
    // Uno ya recogido no se puede seguir anotando, aunque se dejara a medias.
    const { rows } = await client.query<Omit<MarcadorGuardado, 'recienTerminado'>>(
      `select case when recogido_en is null then estado else 'terminado' end as estado, enlace_seguir as "enlaceSeguir"
         from marcadores_partido where partido_id = any($1::uuid[]) order by partido_id limit 1`,
      [partidoIds]
    )
    return { guardado: rows[0] ?? null, consultar: pendientes[0] ?? null }
  })
  if (!guardado) return null
  if (!consultar) return { ...guardado, recienTerminado: false }

  const { estado } = await consultarYGuardar(consultar)
  return { ...guardado, estado, recienTerminado: estado === 'terminado' && guardado.estado !== 'terminado' }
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
        await client.query<{ id: string; marcador_id: string; clave_edicion: string | null }>(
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

  // Ya recogido: sin clave no se puede volver a anotar.
  if (!fila.clave_edicion) return { ok: false, motivo: 'error' }

  const respuesta = await crearPartidoMarcador({ id: fila.marcador_id, ...datos }, fila.clave_edicion)
  if (!respuesta.ok) return respuesta
  const { code, editUrl, followUrl } = respuesta.datos
  if (typeof code !== 'string' || !esEnlaceDelMarcador(editUrl) || !esEnlaceDelMarcador(followUrl)) {
    console.error('marcador: enlaces no válidos')
    return { ok: false, motivo: 'error' }
  }

  await conTransaccionSistema((client) =>
    client.query(
      `update marcadores_partido m set codigo = $2, enlace_seguir = $3, partido_derbi_id = otra.id
         from (select (select x from unnest($4::uuid[]) x, marcadores_partido f where f.id = $1 and x <> f.partido_id limit 1) as id) otra
        where m.id = $1 and (m.codigo, m.enlace_seguir, m.partido_derbi_id) is distinct from ($2, $3, otra.id)`,
      [fila.id, code, followUrl, partidoIds]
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

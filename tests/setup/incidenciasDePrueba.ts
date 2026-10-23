import { conTransaccionPropietario } from './conTransaccionPropietario'
import { tablasPropietario } from './tablasPropietario'

// Una incidencia son dos filas con el mismo id: su operación (estado,
// descripción, ubicación, fechas, quién la reporta y la resuelve) y el
// detalle de `incidencias` (docs/DATABASE.md §«Operaciones e incidencias»).
// Estos helpers las siembran y las leen juntas, con los nombres de campo
// que usan los tests (`reportado_por` es `operaciones.creador_id`).

export type IncidenciaASembrar = {
  tipo: string
  descripcion?: string | null
  reportadoPor?: string | null
  sesionId?: string | null
  partidoId?: string | null
  pabellonId?: string | null
  canchaId?: string | null
  fotoRuta?: string | null
  fotoError?: string | null
}

/** Da de alta una incidencia con `crear_incidencia()` y devuelve su id (registrarlo en la limpieza). */
export async function sembrarIncidencia(datos: IncidenciaASembrar): Promise<string> {
  const { data, error } = await tablasPropietario.rpc('crear_incidencia', {
    p_tipo: datos.tipo,
    p_descripcion: datos.descripcion ?? null,
    p_reportado_por: datos.reportadoPor ?? null,
    p_sesion_id: datos.sesionId ?? null,
    p_partido_id: datos.partidoId ?? null,
    p_pabellon_id: datos.pabellonId ?? null,
    p_cancha_id: datos.canchaId ?? null,
    p_foto_ruta: datos.fotoRuta ?? null,
    p_foto_error: datos.fotoError ?? null,
  })
  if (error) throw new Error(`No se ha podido sembrar la incidencia: ${error.message}`)
  return data as string
}

export type FiltroIncidencias = {
  id?: string
  ids?: string[]
  sesionId?: string
  sesionIds?: string[]
  partidoId?: string
  partidoIds?: string[]
  pabellonId?: string
  canchaId?: string
  tipo?: string
  estado?: string
  origenBalones?: string
}

export type IncidenciaLeida = {
  id: string
  operacion_id: string
  tipo: string
  estado: string
  descripcion: string | null
  sesion_id: string | null
  partido_id: string | null
  pabellon_id: string | null
  cancha_id: string | null
  reportado_por: string | null
  fecha_hora: string
  resuelta_en: string | null
  resuelta_por: string | null
  foto_ruta: string | null
  foto_error: string | null
  tipo_balon: string | null
  balones_faltantes: number | null
  origen_balones: string | null
}

const CONDICIONES: Record<keyof FiltroIncidencias, string> = {
  id: 'i.id = $?::uuid',
  ids: 'i.id = any($?::uuid[])',
  sesionId: 'o.sesion_id = $?::uuid',
  sesionIds: 'o.sesion_id = any($?::uuid[])',
  partidoId: 'o.partido_id = $?::uuid',
  partidoIds: 'o.partido_id = any($?::uuid[])',
  pabellonId: 'o.pabellon_id = $?::uuid',
  canchaId: 'o.cancha_id = $?::uuid',
  tipo: 'i.tipo = $?',
  estado: 'o.estado = $?',
  origenBalones: 'i.origen_balones = $?',
}

/** Incidencias que cumplen todos los filtros, la más antigua primero; los valores salen en JSON, como de `admin.from(...)`. */
export async function leerIncidencias(filtro: FiltroIncidencias): Promise<IncidenciaLeida[]> {
  const claves = (Object.keys(filtro) as (keyof FiltroIncidencias)[]).filter((k) => filtro[k] !== undefined)
  if (claves.length === 0) throw new Error('leerIncidencias necesita al menos un filtro')
  const condiciones = claves.map((k, i) => CONDICIONES[k].replace('$?', `$${i + 1}`))
  return conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ data: IncidenciaLeida[] }>(
      `select coalesce(json_agg(r order by r.fecha_hora, r.id), '[]'::json) as data
         from (
           select i.id, i.operacion_id, i.tipo, o.estado, o.descripcion,
                  o.sesion_id, o.partido_id, o.pabellon_id, o.cancha_id,
                  o.creador_id as reportado_por, o.fecha_hora, o.resuelta_en, o.resuelta_por,
                  i.foto_ruta, i.foto_error, i.tipo_balon, i.balones_faltantes, i.origen_balones
             from incidencias i
             join operaciones o on o.id = i.operacion_id
            where ${condiciones.join(' and ')}
         ) r`,
      claves.map((k) => filtro[k])
    )
    return rows[0].data
  })
}

/** Las filas solo con esos campos, como un `select('a, b')`. */
export function conCampos<K extends keyof IncidenciaLeida>(filas: IncidenciaLeida[], ...campos: K[]): Pick<IncidenciaLeida, K>[] {
  return filas.map((fila) => Object.fromEntries(campos.map((c) => [c, fila[c]])) as Pick<IncidenciaLeida, K>)
}

/** La única incidencia que cumple el filtro; falla si hay ninguna o varias (como `single()`). */
export async function leerIncidencia(filtro: FiltroIncidencias): Promise<IncidenciaLeida> {
  const filas = await leerIncidencias(filtro)
  if (filas.length !== 1) throw new Error(`Se esperaba una incidencia y hay ${filas.length}: ${JSON.stringify(filtro)}`)
  return filas[0]
}

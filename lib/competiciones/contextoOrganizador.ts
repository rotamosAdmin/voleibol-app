import type { PoolClient } from 'pg'
import { faltanDatosOrganizador, type ConfiguracionOrganizador } from '@/lib/temporadas/organizadoresTemporada'
import type { ContextoOrganizador } from './proveedores/CompetitionProvider'
import { camposConfiguracionDelAdaptador } from './proveedores/construirAdaptador'

/**
 * Datos del club de un organizador en una temporada (feature #751): lo que
 * `construirAdaptador` pasa a FMVBAdapter/RFEVBAdapter en vez de las
 * antiguas variables de entorno. Se lee `temporada_organizadores` (feature
 * #750); la temporada sale de la competición o, sin ella, la indica el
 * llamante (o es la activa). Permisos: los comprueba el llamante.
 */

type FilaContexto = {
  temporada_id: string
  temporada_nombre: string
  proveedor_nombre: string
  configuracion: ConfiguracionOrganizador | null
}

function aContexto(fila: FilaContexto | undefined): ContextoOrganizador | null {
  if (!fila) return null
  return {
    temporada: { id: fila.temporada_id, nombre: fila.temporada_nombre },
    proveedorNombre: fila.proveedor_nombre,
    configuracion: fila.configuracion,
  }
}

/** El de la temporada del equipo de la competición, con su proveedor. `null` si la competición no existe. */
export async function contextoDeCompeticion(client: PoolClient, competicionId: string): Promise<ContextoOrganizador | null> {
  const { rows } = await client.query<FilaContexto>(
    `select t.id as temporada_id, t.nombre as temporada_nombre, pc.nombre as proveedor_nombre, o.configuracion
       from competiciones c
       join proveedores_competicion pc on pc.id = c.proveedor_id
       join equipos e on e.id = c.equipo_id
       join temporadas t on t.id = e.temporada_id
       left join temporada_organizadores o on o.temporada_id = t.id and o.proveedor_id = c.proveedor_id
      where c.id = $1`,
    [competicionId]
  )
  return aContexto(rows[0])
}

/**
 * El de un proveedor en una temporada concreta o, con `temporadaId` nulo, en
 * la temporada activa (Pabellones, sin temporada propia). `null` si no
 * existen la temporada (o no hay activa) o el proveedor.
 */
export async function contextoDeTemporada(
  client: PoolClient,
  temporadaId: string | null,
  proveedorId: string
): Promise<ContextoOrganizador | null> {
  const { rows } = await client.query<FilaContexto>(
    `select t.id as temporada_id, t.nombre as temporada_nombre, pc.nombre as proveedor_nombre, o.configuracion
       from temporadas t
       join proveedores_competicion pc on pc.id = $2
       left join temporada_organizadores o on o.temporada_id = t.id and o.proveedor_id = pc.id
      where ($1::uuid is null and t.activa = true) or t.id = $1::uuid
      limit 1`,
    [temporadaId, proveedorId]
  )
  return aContexto(rows[0])
}

/**
 * Ruta de la temporada en la que completar los datos del organizador, si el
 * adaptador los pide y faltan (el «Ir a la temporada» que acompaña al error
 * fuera de esa pantalla). `undefined` si no falta nada o no hay contexto.
 */
export function enlaceSiFaltanDatos(adaptador: string, contexto: ContextoOrganizador | null): string | undefined {
  const campos = camposConfiguracionDelAdaptador(adaptador)
  if (!contexto || campos.length === 0) return undefined
  const faltan = !contexto.configuracion || faltanDatosOrganizador(campos, contexto.configuracion)
  return faltan ? `/admin/temporadas/${contexto.temporada.id}` : undefined
}

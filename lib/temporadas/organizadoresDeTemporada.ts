import type { PoolClient } from 'pg'
import { adaptadorObtieneActas, camposConfiguracionDelAdaptador, escudoOrganizadorDelAdaptador } from '@/lib/competiciones/proveedores/construirAdaptador'
import {
  mismaConfiguracion,
  textosDeConfiguracion,
  validarConfiguracionOrganizador,
  type ConfiguracionOrganizador,
  type OrganizadorCatalogo,
  type OrganizadorSeleccionado,
} from './organizadoresTemporada'

/**
 * Lecturas y escritura de `temporada_organizadores` (feature #750). Las
 * comprobaciones de permiso y de temporada cerrada las hace el llamante
 * (Server Actions de app/admin/temporadas/actions.ts), igual que el resto
 * de escrituras de la temporada.
 */

/** Organizador habilitado en la temporada, con sus competiciones en ella (bloquean deshabilitarlo). */
export type OrganizadorDeTemporada = OrganizadorSeleccionado & { competiciones: number }

/**
 * Todos los proveedores activos (también Manual y CSV si tienen fila), con
 * los campos que pide su adaptador y su logo (feature #762; el de una liga,
 * feature #828, sale de la base de datos). Federaciones primero, luego por nombre.
 */
export async function obtenerCatalogoOrganizadores(client: PoolClient): Promise<OrganizadorCatalogo[]> {
  const { rows } = await client.query<{
    id: string
    code: string
    nombre: string
    descripcion: string | null
    adaptador: string
    logo_url: string | null
    ofrece_acta: boolean
  }>(
    `select id, code, nombre, descripcion, adaptador, logo_url, ofrece_acta
       from proveedores_competicion
      where activo = true
      order by (tipo <> 'federacion'), nombre`
  )
  return rows.map((p) => ({
    proveedorId: p.id,
    code: p.code,
    nombre: p.nombre,
    descripcion: p.descripcion,
    // Feature #828: el logo de una liga es suyo (`logo_url`, editable); el de una federación, el estático de su adaptador.
    escudoUrl: p.logo_url ?? escudoOrganizadorDelAdaptador(p.adaptador),
    campos: camposConfiguracionDelAdaptador(p.adaptador),
    ofreceActa: p.ofrece_acta,
    admiteActa: adaptadorObtieneActas(p.adaptador),
  }))
}

export async function obtenerOrganizadoresDeTemporada(client: PoolClient, temporadaId: string): Promise<OrganizadorDeTemporada[]> {
  const { rows } = await client.query<{ proveedor_id: string; configuracion: ConfiguracionOrganizador; competiciones: number }>(
    `select o.proveedor_id, o.configuracion,
            (select count(*)::int
               from competiciones c
               join equipos e on e.id = c.equipo_id
              where e.temporada_id = o.temporada_id and c.proveedor_id = o.proveedor_id) as competiciones
       from temporada_organizadores o
      where o.temporada_id = $1`,
    [temporadaId]
  )
  return rows.map((o) => ({ proveedorId: o.proveedor_id, configuracion: o.configuracion, competiciones: o.competiciones }))
}

/**
 * Propuesta para una temporada nueva: los organizadores y datos de la
 * temporada más reciente (por fecha de inicio) que sigan activos. Vacía si
 * todavía no hay temporadas.
 */
export async function obtenerPropuestaOrganizadores(client: PoolClient): Promise<OrganizadorSeleccionado[]> {
  const { rows } = await client.query<{ proveedor_id: string; configuracion: ConfiguracionOrganizador }>(
    `select o.proveedor_id, o.configuracion
       from temporada_organizadores o
       join proveedores_competicion pc on pc.id = o.proveedor_id and pc.activo = true
      where o.temporada_id = (select id from temporadas order by fecha_inicio desc, created_at desc limit 1)`
  )
  return rows.map((o) => ({ proveedorId: o.proveedor_id, configuracion: o.configuracion }))
}

/**
 * Deja los organizadores de la temporada como `seleccion`. Valida cada uno
 * con los campos de su adaptador — salvo los que ya estaban habilitados con
 * la misma configuración, para que unos datos incompletos heredados (la
 * migración de la #750 los habilita vacíos) no impidan guardar el resto — y
 * rechaza quitar un organizador con competiciones en la temporada. Devuelve
 * el error o `null`.
 */
export async function guardarOrganizadoresDeTemporada(
  client: PoolClient,
  temporadaId: string,
  seleccion: OrganizadorSeleccionado[]
): Promise<string | null> {
  const catalogo = await obtenerCatalogoOrganizadores(client)
  const actuales = await obtenerOrganizadoresDeTemporada(client, temporadaId)

  const ids = seleccion.map((o) => o.proveedorId)
  if (new Set(ids).size !== ids.length) return 'Hay un organizador repetido.'

  const aGuardar: OrganizadorSeleccionado[] = []
  for (const elegido of seleccion) {
    const actual = actuales.find((o) => o.proveedorId === elegido.proveedorId)
    const configuracion = elegido.configuracion ?? {}
    if (actual && mismaConfiguracion(actual.configuracion, configuracion)) continue

    const organizador = catalogo.find((p) => p.proveedorId === elegido.proveedorId)
    if (!organizador) return 'Uno de los organizadores elegidos no existe o no está activo.'

    const { errores, configuracion: normalizada } = validarConfiguracionOrganizador(
      organizador.campos,
      textosDeConfiguracion(organizador.campos, configuracion)
    )
    const primerError = Object.values(errores)[0]
    if (primerError) return `${organizador.nombre}: ${primerError}`
    aGuardar.push({ proveedorId: elegido.proveedorId, configuracion: normalizada })
  }

  for (const actual of actuales) {
    if (ids.includes(actual.proveedorId) || actual.competiciones === 0) continue
    const nombre = catalogo.find((p) => p.proveedorId === actual.proveedorId)?.nombre ?? 'El organizador'
    return `${nombre} tiene ${actual.competiciones} ${actual.competiciones === 1 ? 'competición' : 'competiciones'} en esta temporada: no se puede deshabilitar.`
  }

  await client.query(
    'delete from temporada_organizadores where temporada_id = $1 and not (proveedor_id = any($2::uuid[]))',
    [temporadaId, ids]
  )
  for (const organizador of aGuardar) {
    await client.query(
      `insert into temporada_organizadores (temporada_id, proveedor_id, configuracion, club_id)
       values ($1, $2, $3, (select club_id from temporadas where id = $1))
       on conflict (temporada_id, proveedor_id)
       do update set configuracion = excluded.configuracion, updated_at = now()`,
      [temporadaId, organizador.proveedorId, JSON.stringify(organizador.configuracion)]
    )
  }
  return null
}

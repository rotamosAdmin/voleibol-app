'use server'

import { refresh } from 'next/cache'
import { accionConPermiso, opcionesAccion } from '@/lib/actions/accion'
import { errorTemporadaCerradaPorId } from '@/lib/db/comprobarTemporadaAbierta'
import { CompetitionService, type ResultadoBusquedaCatalogo } from '@/lib/competiciones/CompetitionService'
import { construirAdaptador } from '@/lib/competiciones/proveedores/construirAdaptador'
import { contextoDeTemporada } from '@/lib/competiciones/contextoOrganizador'
import type { CompetitionProvider, OpcionCatalogoExterno } from '@/lib/competiciones/proveedores/CompetitionProvider'
import { conEnlace, ERROR_NO_ADMIN, type ResultadoCompeticiones } from './competicionesResultado'
import { ErrorDeNegocio, errorDeAccion } from '@/lib/actions/erroresBD'

const ERROR_PROVEEDOR_NO_DISPONIBLE = 'El proveedor no existe o no está activo.'

/**
 * Refresca `catalogo_competiciones_proveedor` para un proveedor con catálogo
 * (issue #359) — construye el adaptador a partir de `proveedores_competicion.adaptador`
 * (`construirAdaptador`, nunca `CompetitionService` sabe de adaptadores
 * concretos) y delega en `CompetitionService.actualizarCatalogo()`. El
 * segundo argumento de `actualizarCatalogo` solo importa para adaptadores que
 * lo usen — hoy ninguno de los dos ya conectados (`ManualAdapter`/`FMVBAdapter`,
 * este calcula su propia temporada vigente) lo necesita, se pasa el nombre
 * del proveedor únicamente por trazabilidad en logs futuros.
 *
 * Feature #751: el catálogo se descubre con los datos del club de
 * `temporadaId` (la temporada en cuya pantalla se está enlazando).
 */
export async function actualizarCatalogoDeProveedor(proveedorId: string, temporadaId: string): Promise<ResultadoCompeticiones> {
  const previo = await accionConPermiso(
    'gestionarDeportivo',
    async (client) => {
      // Feature #754: en una temporada cerrada no se enlaza nada, así que
      // tampoco se descubre su catálogo.
      const errorTemporada = await errorTemporadaCerradaPorId(client, temporadaId)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      const { rows } = await client.query<{ adaptador: string; nombre: string }>(
        'select adaptador, nombre from proveedores_competicion where id = $1 and activo = true',
        [proveedorId]
      )
      const contexto = await contextoDeTemporada(client, temporadaId, proveedorId)
      if (!rows[0]) return { ok: false as const, error: ERROR_PROVEEDOR_NO_DISPONIBLE }
      if (!contexto) return { ok: false as const, error: 'La temporada no existe.' }
      return { ok: true as const, proveedor: rows[0], contexto }
    },
    opcionesAccion('No se ha podido actualizar el catálogo', { errorSinPermiso: ERROR_NO_ADMIN })
  )
  if (!previo.ok) return previo

  try {
    const { adaptador, nombre } = previo.proveedor
    const servicio = new CompetitionService(construirAdaptador(adaptador, previo.contexto))
    const resultado = conEnlace(await servicio.actualizarCatalogo(proveedorId, nombre), adaptador, previo.contexto)
    if (resultado.ok) refresh()
    return resultado
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido actualizar el catálogo')
  }
}

/**
 * Comprueba `gestionarDeportivo` y resuelve el `adaptador` de un proveedor
 * activo, en una sola transacción — compartido por `buscarCompeticionPorIdAction()`
 * y `explorarCatalogoAction()` (issue #524), mismo criterio ya usado por
 * `actualizarCatalogoDeProveedor()`/`sincronizarCompeticionAction()`.
 */
function resolverProveedorActivo(proveedorId: string, accion: string) {
  return accionConPermiso(
    'gestionarDeportivo',
    async (client) => {
      const { rows } = await client.query<{ adaptador: string }>(
        'select adaptador from proveedores_competicion where id = $1 and activo = true',
        [proveedorId]
      )
      if (!rows[0]) return { ok: false as const, error: ERROR_PROVEEDOR_NO_DISPONIBLE }
      return { ok: true as const, adaptador: rows[0].adaptador }
    },
    opcionesAccion(accion, { errorSinPermiso: ERROR_NO_ADMIN })
  )
}

/**
 * Busca una competición del proveedor por su id externo y, si existe, la
 * añade a `catalogo_competiciones_proveedor` (issue #524) — resuelve el grupo
 * que el admin ha localizado navegando `ExploradorCatalogoCompleto` (nunca un
 * id escrito a mano), vía de escape cuando "Actualizar catálogo" no trae una
 * competición que el club sí tiene asignada en la federación (relación
 * equipo↔club↔grupo perdida en el sistema del proveedor, sin que la propia
 * competición deje de existir).
 */
export async function buscarCompeticionPorIdAction(proveedorId: string, externalId: string): Promise<ResultadoBusquedaCatalogo> {
  const idBuscado = externalId.trim()
  if (!idBuscado) return { ok: false, error: 'Escribe el id de la competición.' }

  const previo = await resolverProveedorActivo(proveedorId, 'No se ha podido buscar la competición')
  if (!previo.ok) return previo

  try {
    const servicio = new CompetitionService(construirAdaptador(previo.adaptador))
    const resultado = await servicio.buscarCompeticionPorId(proveedorId, idBuscado)
    if (resultado.ok) refresh()
    return resultado
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido buscar la competición')
  }
}

export type NivelCatalogoCompleto = 'tipos' | 'competiciones' | 'divisiones' | 'fases' | 'grupos'
export type ResultadoExploracionCatalogo = { ok: true; opciones: OpcionCatalogoExterno[] } | { ok: false; error: string }

const SIN_SOPORTE_EXPLORACION = 'Este proveedor no admite explorar su catálogo completo.'

function explorarNivel(provider: CompetitionProvider, nivel: NivelCatalogoCompleto, idPadre: string | undefined): Promise<OpcionCatalogoExterno[]> {
  switch (nivel) {
    case 'tipos':
      if (!provider.listarTiposCatalogo) throw new ErrorDeNegocio(SIN_SOPORTE_EXPLORACION)
      return provider.listarTiposCatalogo()
    case 'competiciones':
      if (!provider.listarCompeticionesDeTipo) throw new ErrorDeNegocio(SIN_SOPORTE_EXPLORACION)
      return provider.listarCompeticionesDeTipo(idPadre ?? '')
    case 'divisiones':
      if (!provider.listarDivisionesDeCompeticion) throw new ErrorDeNegocio(SIN_SOPORTE_EXPLORACION)
      return provider.listarDivisionesDeCompeticion(idPadre ?? '')
    case 'fases':
      if (!provider.listarFasesDeDivision) throw new ErrorDeNegocio(SIN_SOPORTE_EXPLORACION)
      return provider.listarFasesDeDivision(idPadre ?? '')
    case 'grupos':
      if (!provider.listarGruposDeFase) throw new ErrorDeNegocio(SIN_SOPORTE_EXPLORACION)
      return provider.listarGruposDeFase(idPadre ?? '')
  }
}

/**
 * Exploración en cascada del catálogo completo de un proveedor (issue #524)
 * — un nivel por llamada (Tipo → Competición → División → Fase → Grupo),
 * consumido por `ExploradorCatalogoCompleto`. Vía de escape cuando
 * "Actualizar catálogo" (limitado a lo que el proveedor asocia al club) no
 * trae una competición que el club sí tiene de verdad. `idPadre` es el id
 * elegido en el nivel anterior (ausente solo para `nivel: 'tipos'`, el
 * primero). El grupo final que el admin elige se resuelve por separado con
 * `buscarCompeticionPorIdAction()`, que además lo cachea en
 * `catalogo_competiciones_proveedor`.
 */
export async function explorarCatalogoAction(
  proveedorId: string,
  nivel: NivelCatalogoCompleto,
  idPadre?: string
): Promise<ResultadoExploracionCatalogo> {
  const previo = await resolverProveedorActivo(proveedorId, 'No se ha podido explorar el catálogo')
  if (!previo.ok) return previo

  try {
    const opciones = await explorarNivel(construirAdaptador(previo.adaptador), nivel, idPadre)
    return { ok: true, opciones }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido explorar el catálogo')
  }
}

/**
 * Equipos de una competición del catálogo, para elegir el propio al enlazarla
 * (feature #1063): solo los organizadores que no asocian equipos a un club
 * (Clupik, que los lee de la clasificación subida a Storage).
 */
export async function equiposExternosAction(
  proveedorId: string,
  externalId: string,
  temporadaExterna: string
): Promise<ResultadoExploracionCatalogo> {
  const previo = await resolverProveedorActivo(proveedorId, 'No se han podido leer los equipos del grupo')
  if (!previo.ok) return previo

  try {
    const provider = construirAdaptador(previo.adaptador)
    if (!provider.listarEquiposExternos) throw new ErrorDeNegocio('Este organizador no necesita elegir el equipo.')
    return { ok: true, opciones: await provider.listarEquiposExternos({ externalId, temporadaExterna }) }
  } catch (error) {
    return errorDeAccion(error, 'No se han podido leer los equipos del grupo')
  }
}

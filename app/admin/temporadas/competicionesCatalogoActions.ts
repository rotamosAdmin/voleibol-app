'use server'

import { refresh } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { errorTemporadaCerradaPorId } from '@/lib/db/comprobarTemporadaAbierta'
import { CompetitionService, type ResultadoBusquedaCatalogo } from '@/lib/competiciones/CompetitionService'
import { construirAdaptador } from '@/lib/competiciones/proveedores/construirAdaptador'
import { contextoDeTemporada } from '@/lib/competiciones/contextoOrganizador'
import type { CompetitionProvider, OpcionCatalogoExterno } from '@/lib/competiciones/proveedores/CompetitionProvider'
import { conEnlace, ERROR_NO_ADMIN, type ResultadoCompeticiones } from './competicionesResultado'
import { ErrorDeNegocio, ERROR_SESION_CADUCADA, errorDeAccion } from '@/lib/actions/erroresBD'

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
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    const previo = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return { esAdmin: false as const, proveedor: null, contexto: null }

      // Feature #754: en una temporada cerrada no se enlaza nada, así que
      // tampoco se descubre su catálogo.
      const errorTemporada = await errorTemporadaCerradaPorId(client, temporadaId)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      const { rows } = await client.query<{ adaptador: string; nombre: string }>(
        'select adaptador, nombre from proveedores_competicion where id = $1 and activo = true',
        [proveedorId]
      )
      return {
        esAdmin: true as const,
        proveedor: rows[0] ?? null,
        contexto: await contextoDeTemporada(client, temporadaId, proveedorId),
      }
    }, usuarioId)

    if (!previo.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    if (!previo.proveedor) return { ok: false, error: 'El proveedor no existe o no está activo.' }
    if (!previo.contexto) return { ok: false, error: 'La temporada no existe.' }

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
 * Comprueba `es_admin()` y resuelve el `adaptador` de un proveedor activo, en
 * una sola transacción — compartido por `buscarCompeticionPorIdAction()` y
 * `explorarCatalogoAction()` (issue #524), mismo criterio ya usado por
 * `actualizarCatalogoDeProveedor()`/`sincronizarCompeticionAction()`.
 */
async function resolverProveedorActivoComoAdmin(
  usuarioId: string,
  proveedorId: string
): Promise<{ esAdmin: boolean; adaptador: string | null }> {
  return conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return { esAdmin: false, adaptador: null }

    const { rows } = await client.query<{ adaptador: string }>(
      'select adaptador from proveedores_competicion where id = $1 and activo = true',
      [proveedorId]
    )
    return { esAdmin: true, adaptador: rows[0]?.adaptador ?? null }
  }, usuarioId)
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
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  const idBuscado = externalId.trim()
  if (!idBuscado) return { ok: false, error: 'Escribe el id de la competición.' }

  try {
    const previo = await resolverProveedorActivoComoAdmin(usuarioId, proveedorId)
    if (!previo.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    if (!previo.adaptador) return { ok: false, error: 'El proveedor no existe o no está activo.' }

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
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    const previo = await resolverProveedorActivoComoAdmin(usuarioId, proveedorId)
    if (!previo.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    if (!previo.adaptador) return { ok: false, error: 'El proveedor no existe o no está activo.' }

    const opciones = await explorarNivel(construirAdaptador(previo.adaptador), nivel, idPadre)
    return { ok: true, opciones }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido explorar el catálogo')
  }
}

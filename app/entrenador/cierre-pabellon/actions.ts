'use server'

import { refresh } from 'next/cache'
import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { errorTemporadaCerrada } from '@/lib/db/comprobarTemporadaAbierta'
import {
  asignarCierrePendiente,
  entrenadoresDelUltimoTurno,
  guardarCierreCompletado,
  itemsChecklistDePabellon,
  referenciaDePartido,
  referenciaDeSesion,
  requiereChecklist,
  type EntrenadorTurno,
  type FotoSubida,
  type ReferenciaCierre,
} from '@/lib/pabellones/cierrePabellon'
import { horaSubidaDeRutaFotoCierre, itemsSinCompletar, type ItemChecklist, type MarcaChecklist } from '@/lib/pabellones/checklist'
import { avisarIncidenciasBalones, sincronizarBalonesAlCerrar, sincronizarBalonesPartido } from '@/lib/pabellones/incidenciasBalones'
import { borrarFotosCierre, existeFotoCierre, subirFotoCierre } from '@/lib/pabellones/fotosCierre'
import { puedeEditarSesion } from '@/lib/entrenador/puedeEditarSesion'
import { idSesionPareja } from '@/lib/db/fusionHorarios'

// Feature #450: checklist de cierre del pabellón. Al cerrar la última
// actividad del día en un pabellón con checklist (un entrenamiento, o un
// partido local con «Finalizar partido»), no se cierra hasta completarla.
// `pendiente` = una checklist ya asignada (por reasignación o por cierre
// automático) que su dueño completa desde el aviso del dashboard.

export type ObjetivoCierre =
  | { tipo: 'sesion'; id: string; comentario?: string | null }
  | { tipo: 'partido'; id: string }
  | { tipo: 'pendiente'; id: string }

export type DatosChecklistCierre = {
  pabellonId: string
  pabellonNombre: string
  fecha: string
  items: ItemChecklist[]
  companeros: EntrenadorTurno[]
}

export type ResultadoCierre = { ok: true } | { ok: false; error: string }

type Resuelto = { ref: ReferenciaCierre; sesionIds: string[]; partidoId: string | null }

/**
 * Autoriza el objetivo (mismas reglas que editar su sesión / partido) y
 * devuelve su pabellón y día. La pareja de un entrenamiento fusionado se
 * calcula aquí, nunca la manda el cliente (techdebt #893).
 */
async function resolverObjetivo(client: PoolClient, objetivo: ObjetivoCierre, usuarioId: string): Promise<Resuelto | null> {
  if (objetivo.tipo === 'sesion') {
    if (!(await puedeEditarSesion(client, objetivo.id, usuarioId))) return null
    const ref = await referenciaDeSesion(client, objetivo.id)
    if (!ref) return null
    const parejaId = await idSesionPareja(client, objetivo.id)
    return { ref, sesionIds: [objetivo.id, ...(parejaId ? [parejaId] : [])], partidoId: null }
  }

  if (objetivo.tipo === 'partido') {
    const { rows } = await client.query<{ es_admin: boolean; responsable_id: string | null; es_local: boolean; estado: string; equipo_id: string }>(
      `select es_admin() as es_admin, coalesce(p.entrenador_real_id, p.entrenador_id) as responsable_id,
              p.es_local, p.estado, e.equipo_id
         from partidos p join eventos e on e.id = p.evento_id where p.id = $1`,
      [objetivo.id]
    )
    const fila = rows[0]
    if (!fila || !(fila.es_admin || (fila.responsable_id === usuarioId && (await comprobarPermiso(client, 'accederEntrenador'))))) return null
    if (!fila.es_local || fila.estado === 'cancelado' || fila.estado === 'aplazado') return null
    if (await errorTemporadaCerrada(client, fila.equipo_id)) return null
    const ref = await referenciaDePartido(client, objetivo.id)
    return ref ? { ref, sesionIds: [], partidoId: objetivo.id } : null
  }

  const { rows } = await client.query<{ pabellon_id: string; fecha: string; asignado_a: string | null; es_admin: boolean }>(
    `select pabellon_id, fecha::text, asignado_a, es_admin() as es_admin
       from cierres_pabellon where id = $1 and estado = 'pendiente'`,
    [objetivo.id]
  )
  const fila = rows[0]
  if (!fila || !(fila.es_admin || fila.asignado_a === usuarioId)) return null
  return { ref: { pabellonId: fila.pabellon_id, fecha: fila.fecha }, sesionIds: [], partidoId: null }
}

/**
 * Cierra de verdad la actividad que dispara la checklist. Feature #267: lo
 * que falta de balones al cerrarla abre su incidencia de material; devuelve
 * los ids de las que se han creado, para avisar por email tras confirmar.
 */
async function cerrarActividad(client: PoolClient, objetivo: ObjetivoCierre, resuelto: Resuelto): Promise<Array<string | null>> {
  if (objetivo.tipo === 'sesion') {
    await client.query("update sesiones set estado = 'finalizada', observaciones = $2 where id = any($1::uuid[])", [
      resuelto.sesionIds,
      objetivo.comentario ?? null,
    ])
    return sincronizarBalonesAlCerrar(client, { sesionId: objetivo.id, parejaId: resuelto.sesionIds[1] ?? null })
  }
  if (objetivo.tipo === 'partido') {
    await client.query('update partidos set cierre_material_en = coalesce(cierre_material_en, now()) where id = $1', [objetivo.id])
    return [await sincronizarBalonesPartido(client, objetivo.id)]
  }
  return []
}

async function necesitaChecklist(client: PoolClient, resuelto: Resuelto, objetivo: ObjetivoCierre) {
  if (objetivo.tipo === 'pendiente') {
    return { requiere: true, items: await itemsChecklistDePabellon(client, resuelto.ref.pabellonId) }
  }
  return requiereChecklist(client, resuelto.ref, { sesionIds: resuelto.sesionIds, partidoId: resuelto.partidoId })
}

export async function cargarChecklistCierre(
  objetivo: ObjetivoCierre
): Promise<({ ok: true } & DatosChecklistCierre) | { ok: false; error: string }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  try {
    return await conTransaccion(async (client) => {
      const resuelto = await resolverObjetivo(client, objetivo, usuarioId)
      if (!resuelto) return { ok: false as const, error: 'No tienes permiso sobre este cierre.' }
      const { requiere, items } = await necesitaChecklist(client, resuelto, objetivo)
      if (!requiere) return { ok: false as const, error: 'Ya no hace falta pasar la checklist.' }
      const { rows } = await client.query<{ nombre: string }>('select nombre from pabellones where id = $1', [resuelto.ref.pabellonId])
      return {
        ok: true as const,
        pabellonId: resuelto.ref.pabellonId,
        pabellonNombre: rows[0]?.nombre ?? '',
        fecha: resuelto.ref.fecha,
        items,
        companeros: await entrenadoresDelUltimoTurno(client, resuelto.ref, usuarioId),
      }
    }, usuarioId)
  } catch (error) {
    return { ok: false, error: 'No se ha podido cargar la checklist: ' + (error as Error).message }
  }
}

/** Sube una foto de un elemento nada más elegirla (una por petición: el cuerpo de una Server Action admite 1 MB). */
export async function subirFotoChecklist(
  formData: FormData
): Promise<{ ok: true; ruta: string; subidaEn: string } | { ok: false; error: string }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  const pabellonId = String(formData.get('pabellonId') ?? '')
  const fecha = String(formData.get('fecha') ?? '')
  const foto = formData.get('foto')
  if (!/^[0-9a-f-]{36}$/.test(pabellonId) || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !(foto instanceof File)) {
    return { ok: false, error: 'Datos de la foto no válidos.' }
  }

  try {
    const autorizado = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'accederEntrenador')) && !(await comprobarPermiso(client, 'gestionarClub'))) return false
      const { rows } = await client.query('select 1 from pabellones where id = $1', [pabellonId])
      return rows.length > 0
    }, usuarioId)
    if (!autorizado) return { ok: false, error: 'No tienes permiso para subir esta foto.' }
  } catch (error) {
    return { ok: false, error: 'No se ha podido subir la foto: ' + (error as Error).message }
  }

  const resultado = await subirFotoCierre(pabellonId, fecha, foto)
  return resultado.ok ? { ok: true, ruta: resultado.ruta, subidaEn: resultado.subidaEn.toISOString() } : resultado
}

/** Completa la checklist y, a la vez, cierra la actividad que la disparó. */
export async function completarChecklistCierre(
  objetivo: ObjetivoCierre,
  marcas: Record<string, MarcaChecklist>
): Promise<ResultadoCierre> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    // Fuera de la transacción: comprobar los ficheros es una llamada a Storage.
    const previo = await conTransaccion(async (client) => {
      const resuelto = await resolverObjetivo(client, objetivo, usuarioId)
      if (!resuelto) return null
      return { resuelto, ...(await necesitaChecklist(client, resuelto, objetivo)) }
    }, usuarioId)
    if (!previo) return { ok: false, error: 'No tienes permiso sobre este cierre.' }
    if (!previo.requiere) return { ok: false, error: 'Ya no hace falta pasar la checklist.' }

    const pendientes = itemsSinCompletar(previo.items, marcas)
    if (pendientes.length > 0) {
      return { ok: false, error: `Faltan ${pendientes.length} elemento(s) por completar.` }
    }

    const fotos = new Map<string, FotoSubida>()
    for (const item of previo.items) {
      const ruta = marcas[item.id]?.fotoRuta
      if (!ruta) continue
      const subidaEn = horaSubidaDeRutaFotoCierre(ruta, previo.resuelto.ref.pabellonId, previo.resuelto.ref.fecha)
      if (!subidaEn || !(await existeFotoCierre(ruta))) return { ok: false, error: `La foto de «${item.texto}» no es válida. Vuelve a subirla.` }
      fotos.set(item.id, { itemId: item.id, ruta, subidaEn })
    }

    let incidenciaIds: Array<string | null> = []
    const resultado = await conTransaccion(async (client) => {
      const resuelto = await resolverObjetivo(client, objetivo, usuarioId)
      if (!resuelto) return 'permiso' as const
      const { requiere, items } = await necesitaChecklist(client, resuelto, objetivo)
      if (!requiere) return 'sobra' as const
      // Si los elementos cambiaron entre la carga y ahora, no se da por buena una marca vieja.
      if (items.length !== previo.items.length || itemsSinCompletar(items, marcas).length > 0) return 'cambio' as const
      await guardarCierreCompletado(client, resuelto.ref, usuarioId, items, fotos)
      incidenciaIds = await cerrarActividad(client, objetivo, resuelto)
      return 'ok' as const
    }, usuarioId)

    if (resultado !== 'ok') await borrarFotosCierre([...fotos.values()].map((f) => f.ruta))
    if (resultado === 'permiso') return { ok: false, error: 'No tienes permiso sobre este cierre.' }
    if (resultado === 'sobra') return { ok: false, error: 'Ya no hace falta pasar la checklist.' }
    if (resultado === 'cambio') return { ok: false, error: 'La checklist ha cambiado. Ábrela de nuevo.' }
    avisarIncidenciasBalones(incidenciaIds)
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido completar la checklist: ' + (error as Error).message }
  }
}

/**
 * Pasa la checklist a otro entrenador del último turno. Quien reasigna
 * cierra lo suyo (su entrenamiento o partido) y la checklist queda pendiente
 * de la otra persona, que la ve en su dashboard.
 */
export async function reasignarChecklistCierre(objetivo: ObjetivoCierre, nuevoUsuarioId: string): Promise<ResultadoCierre> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    let incidenciaIds: Array<string | null> = []
    const resultado = await conTransaccion(async (client) => {
      const resuelto = await resolverObjetivo(client, objetivo, usuarioId)
      if (!resuelto) return { ok: false as const, error: 'No tienes permiso sobre este cierre.' }
      const { requiere } = await necesitaChecklist(client, resuelto, objetivo)
      if (!requiere) return { ok: false as const, error: 'Ya no hace falta pasar la checklist.' }
      const companeros = await entrenadoresDelUltimoTurno(client, resuelto.ref, usuarioId)
      if (!companeros.some((c) => c.id === nuevoUsuarioId)) {
        return { ok: false as const, error: 'Solo puedes reasignarla a un entrenador del último turno.' }
      }
      incidenciaIds = await cerrarActividad(client, objetivo, resuelto)
      await asignarCierrePendiente(client, resuelto.ref, nuevoUsuarioId)
      refresh()
      return { ok: true as const }
    }, usuarioId)
    avisarIncidenciasBalones(incidenciaIds)
    return resultado
  } catch (error) {
    return { ok: false, error: 'No se ha podido reasignar: ' + (error as Error).message }
  }
}

/**
 * «Finalizar partido»: cierra el partido para la gestión del material. Si
 * era lo último del día en un pabellón con checklist, no lo cierra y avisa
 * (`requiereChecklist`) para que el cliente abra la checklist.
 */
export async function cerrarPartidoMaterial(
  partidoId: string
): Promise<{ ok: true } | { ok: false; error: string; requiereChecklist?: true }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    let incidenciaIds: Array<string | null> = []
    const resultado = await conTransaccion(async (client) => {
      const objetivo: ObjetivoCierre = { tipo: 'partido', id: partidoId }
      const resuelto = await resolverObjetivo(client, objetivo, usuarioId)
      if (!resuelto) return { ok: false as const, error: 'No tienes permiso sobre este partido' }
      const { requiere } = await necesitaChecklist(client, resuelto, objetivo)
      if (requiere) return { ok: false as const, error: 'Completa la checklist del pabellón para cerrar el partido.', requiereChecklist: true as const }
      incidenciaIds = await cerrarActividad(client, objetivo, resuelto)
      refresh()
      return { ok: true as const }
    }, usuarioId)
    avisarIncidenciasBalones(incidenciaIds)
    return resultado
  } catch (error) {
    return { ok: false, error: 'No se ha podido finalizar: ' + (error as Error).message }
  }
}

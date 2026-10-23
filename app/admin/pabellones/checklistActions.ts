'use server'

import { refresh } from 'next/cache'
import type { PoolClient } from 'pg'
import { accionConPermiso } from '@/lib/actions/accion'
import { datosSeguros } from '@/lib/actions/erroresBD'
import { validarTextoItemChecklist } from '@/lib/pabellones/checklist'
import { cierresDePabellon, type DiaCierresPabellon, type ItemCierreDia } from '@/lib/pabellones/cierrePabellon'
import { firmarUrlFotoCierre } from '@/lib/pabellones/fotosCierre'

// Feature #450: el administrador define la checklist de cierre de cada
// pabellón (añadir, editar, eliminar y reordenar elementos). Solo con
// `gestionarClub`, como el resto de la edición del pabellón.

export type ResultadoChecklist = { ok: true } | { ok: false; error: string }

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

function comoAdmin(fn: (client: PoolClient) => Promise<ResultadoChecklist>): Promise<ResultadoChecklist> {
  return accionConPermiso('gestionarClub', (client) => fn(client), {
    contexto: 'Error al guardar la checklist:',
    errorGenerico: 'No se ha podido guardar. Inténtalo de nuevo.',
    errorSinPermiso: ERROR_NO_ADMIN,
  })
}

/** Alta (`itemId` null) o edición de un elemento. Un alta va al final de la lista. */
export async function guardarItemChecklist(
  pabellonId: string,
  itemId: string | null,
  texto: string,
  requiereFoto: boolean
): Promise<ResultadoChecklist> {
  const valido = validarTextoItemChecklist(texto)
  if (!valido.ok) return valido
  return comoAdmin(async (client) => {
    if (itemId) {
      const { rowCount } = await client.query(
        'update pabellon_checklist_items set texto = $3, requiere_foto = $4 where id = $1 and pabellon_id = $2',
        [itemId, pabellonId, valido.valor, requiereFoto]
      )
      if (!rowCount) return { ok: false, error: 'El elemento ya no existe.' }
    } else {
      await client.query(
        `insert into pabellon_checklist_items (pabellon_id, texto, requiere_foto, orden)
         values ($1, $2, $3, (select coalesce(max(orden), 0) + 1 from pabellon_checklist_items where pabellon_id = $1))`,
        [pabellonId, valido.valor, requiereFoto]
      )
    }
    refresh()
    return { ok: true }
  })
}

export async function eliminarItemChecklist(pabellonId: string, itemId: string): Promise<ResultadoChecklist> {
  return comoAdmin(async (client) => {
    await client.query('delete from pabellon_checklist_items where id = $1 and pabellon_id = $2', [itemId, pabellonId])
    refresh()
    return { ok: true }
  })
}

/** Sube o baja un elemento una posición; renumera la lista entera para no arrastrar huecos ni empates. */
export async function moverItemChecklist(pabellonId: string, itemId: string, sentido: 'arriba' | 'abajo'): Promise<ResultadoChecklist> {
  return comoAdmin(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      'select id from pabellon_checklist_items where pabellon_id = $1 order by orden, created_at for update',
      [pabellonId]
    )
    const ids = rows.map((r) => r.id)
    const posicion = ids.indexOf(itemId)
    const destino = sentido === 'arriba' ? posicion - 1 : posicion + 1
    if (posicion === -1 || destino < 0 || destino >= ids.length) return { ok: true }
    ;[ids[posicion], ids[destino]] = [ids[destino], ids[posicion]]
    for (let i = 0; i < ids.length; i++) {
      await client.query('update pabellon_checklist_items set orden = $2 where id = $1', [ids[i], i + 1])
    }
    refresh()
    return { ok: true }
  })
}

export type ItemCierreConFoto = ItemCierreDia & { fotoUrl: string | null }
export type DiaCierresConFotos = Omit<DiaCierresPabellon, 'cierre'> & {
  cierre: (Omit<NonNullable<DiaCierresPabellon['cierre']>, 'items'> & { items: ItemCierreConFoto[] }) | null
}

/**
 * Cierres de un pabellón para «Ver cierres» (checklists completadas o
 * pendientes y entrenamientos cerrados por el sistema). Solo lectura: lo ve
 * quien puede ver los pabellones. Las fotos van con URL firmada de corta
 * duración (el bucket es privado).
 */
export async function cargarCierresPabellon(
  pabellonId: string
): Promise<{ ok: true; dias: DiaCierresConFotos[] } | { ok: false; error: string }> {
  const lectura = await accionConPermiso<{ ok: true; dias: DiaCierresPabellon[] } | { ok: false; error: string }>(
    'verPabellones',
    async (client) => ({ ok: true, dias: await cierresDePabellon(client, pabellonId) }),
    { contexto: 'Error al cargar los cierres:', errorGenerico: 'No se han podido cargar los cierres. Inténtalo de nuevo.', errorSinPermiso: 'No tienes permiso para ver los cierres.' }
  )
  if (!lectura.ok) return lectura
  const { dias } = lectura
  try {
    const conFotos = await Promise.all(
      dias.map(async (dia) => ({
        ...dia,
        cierre: dia.cierre && {
          ...dia.cierre,
          items: await Promise.all(
            dia.cierre.items.map(async (item) => ({ ...item, fotoUrl: item.fotoRuta ? await firmarUrlFotoCierre(item.fotoRuta) : null }))
          ),
        },
      }))
    )
    return { ok: true, dias: conFotos }
  } catch (error) {
    console.error('Error al firmar las fotos de los cierres:', datosSeguros(error))
    return { ok: false, error: 'No se han podido cargar los cierres. Inténtalo de nuevo.' }
  }
}

'use server'

// Sin permiso de rol: basta una sesión y escribe con `conTransaccionSistema`,
// así que no pasa por accion.ts.

import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { alertaActiva } from '@/lib/operaciones/configuracionAlertas'

const AREA_RESPONSABLE = 'Administración'
// Marcador fijo al principio de la descripción, mismo criterio que
// detectarAlertasInvitacionNoAceptada (no hay columna de subtipo): con él se
// deduplica y se cuenta el tope.
const MARCADOR = 'Página no encontrada: '
const LONGITUD_MAXIMA_RUTA = 300
const MAXIMO_ALERTAS_ABIERTAS = 5

/**
 * Deja solo el pathname (sin query ni hash ni caracteres de control),
 * acotado a `LONGITUD_MAXIMA_RUTA`. Lo que no tenga forma de ruta no se
 * registra: la acción es un endpoint HTTP y el argumento puede ser
 * cualquier cosa, no solo lo que manda PaginaNoEncontrada.
 */
function normalizarRuta(ruta: unknown): string | null {
  if (typeof ruta !== 'string') return null
  const pathname = ruta.split(/[?#]/, 1)[0].replace(/[\u0000-\u001f\u007f]/g, '')
  if (!pathname.startsWith('/')) return null
  return pathname.slice(0, LONGITUD_MAXIMA_RUTA)
}

/**
 * Registra una alerta de tipo 'alerta' en operaciones (issue #310) cuando
 * alguien con sesión visita una ruta que no existe (app/not-found.tsx
 * dispara esto vía app/PaginaNoEncontrada.tsx). La genera el propio
 * sistema, sin creador_id, visible en /admin/operaciones.
 *
 * Es una Server Action, es decir, un endpoint público, así que se acota
 * (bugfix #888):
 * - sin sesión no registra nada;
 * - una sola alerta abierta por ruta (resuelta, puede volver a saltar);
 * - como mucho `MAXIMO_ALERTAS_ABIERTAS` abiertas a la vez, para que ni un
 *   usuario con sesión pidiendo rutas distintas llene la bandeja.
 */
export async function registrarPaginaHuerfana(ruta: string): Promise<void> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return
  const rutaNormalizada = normalizarRuta(ruta)
  if (!rutaNormalizada) return

  const identidad = await obtenerIdentidad(usuarioId)
  const base = `${MARCADOR}${rutaNormalizada}`
  const quien = identidad ? ` (visitada por ${identidad.nombre})` : ''

  await conTransaccionSistema(async (client) => {
    if (!(await alertaActiva(client, 'pagina_no_encontrada'))) return

    // Serializa las visitas simultáneas: sin el cerrojo, dos podrían pasar
    // la comprobación a la vez y crear dos filas o superar el tope.
    await client.query(`select pg_advisory_xact_lock(hashtext('alerta_pagina_no_encontrada'))`)

    // starts_with y no like: un % o _ en la ruta no debe hacer de comodín.
    const { rows } = await client.query<{ abiertas: number; repetida: boolean }>(
      `select count(*)::int as abiertas,
              coalesce(bool_or(descripcion = $2 or starts_with(descripcion, $2 || ' (visitada por ')), false) as repetida
         from operaciones
        where tipo = 'alerta' and estado = 'abierta' and starts_with(descripcion, $1)`,
      [MARCADOR, base]
    )
    if (rows[0].repetida || rows[0].abiertas >= MAXIMO_ALERTAS_ABIERTAS) return

    await client.query(
      `insert into operaciones (tipo, area_responsable, descripcion)
       values ('alerta', $1, $2)`,
      [AREA_RESPONSABLE, `${base}${quien}`]
    )
  })
}

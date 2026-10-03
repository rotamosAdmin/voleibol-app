'use server'

import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { alertaActiva } from '@/lib/operaciones/configuracionAlertas'

const AREA_RESPONSABLE = 'Administración'

/**
 * Registra una alerta de tipo 'alerta' en operaciones (issue #310) cuando
 * alguien visita una ruta que no existe (app/not-found.tsx dispara esto vía
 * app/PaginaNoEncontrada.tsx). Mismo criterio que
 * detectarAlertasEntrenamientoInsuficiente(): la genera el propio sistema,
 * sin creador_id, visible en /admin/operaciones. A diferencia de esa función
 * (barrido bajo demanda, deduplicado), esta se dispara al vuelo, una vez por
 * visita, sin deduplicar — no hay forma de saber en el servidor si dos
 * visitas a la misma ruta rota son la misma persona reintentando o gente
 * distinta, y la issue no pide agruparlas.
 */
export async function registrarPaginaHuerfana(ruta: string): Promise<void> {
  const usuarioId = await obtenerUsuarioActual()
  const identidad = usuarioId ? await obtenerIdentidad(usuarioId) : null
  const quien = identidad ? ` (visitada por ${identidad.nombre})` : ''

  await conTransaccionSistema(async (client) => {
    if (!(await alertaActiva(client, 'pagina_no_encontrada'))) return

    await client.query(
      `insert into operaciones (tipo, area_responsable, descripcion)
       values ('alerta', $1, $2)`,
      [AREA_RESPONSABLE, `Página no encontrada: ${ruta}${quien}`]
    )
  })
}

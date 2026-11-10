'use server'

import { lecturaConPermiso } from '@/lib/actions/accion'
import { cualquierSesion } from '@/lib/actions/autorizaciones'
import { obtenerInformacionEquipo, type InformacionDeEquipo } from '@/lib/equipos/obtenerInformacionEquipo'
import { esUuid } from '@/lib/validacion'

/**
 * Feature #1066: información de un equipo para el modal que abre su nombre en
 * la lista y el detalle de un partido (`InformacionEquipoModal`), para
 * cualquier persona con sesión — es información de la competición, la misma
 * que ya ve en la clasificación y publica la web pública. Lo pasa cada layout
 * a `ProveedorAnalisisRival`. `null` si el id no es válido o el equipo no
 * existe.
 */
export async function obtenerInformacionEquipoAction(equipoId: string): Promise<InformacionDeEquipo | null> {
  if (!esUuid(equipoId)) return null
  return lecturaConPermiso<InformacionDeEquipo | null>(cualquierSesion, (client) => obtenerInformacionEquipo(client, equipoId), null)
}

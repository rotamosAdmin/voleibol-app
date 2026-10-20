import { conTransaccion } from '@/lib/db/conTransaccion'
import { filtroOperacionesVisibles } from '@/lib/operaciones/visibilidad'

export type OperacionesPendientesTipo = 'incidencia' | 'alerta' | 'solicitud' | 'tarea'

export type OperacionesPendientesConteo = Record<OperacionesPendientesTipo, number>

const TIPOS: OperacionesPendientesTipo[] = ['incidencia', 'alerta', 'solicitud', 'tarea']

/**
 * Conteo de operaciones abiertas por tipo para el bloque "Operaciones
 * pendientes" del Resumen de Administración (issue #381, épica #377).
 * El mockup `docs/mockups/components/operacionesPendientes.png` mostraba
 * "cancelaciones/reasignaciones/incidencias", categorías que no existen en
 * `operaciones` — el usuario decidió sustituirlas por los 4 tipos reales
 * (incidencia/alerta/solicitud/tarea, ver docs/DESIGN.md). Cuenta solo las
 * que quien mira ve en la bandeja (feature #603: el director técnico, las
 * suyas — lib/operaciones/visibilidad.ts).
 */
export async function obtenerOperacionesPendientes(
  usuarioId?: string
): Promise<{ conteo: OperacionesPendientesConteo; error: string | null }> {
  const vacio: OperacionesPendientesConteo = { incidencia: 0, alerta: 0, solicitud: 0, tarea: 0 }

  if (!usuarioId) {
    return { conteo: vacio, error: null }
  }

  const datos = await conTransaccion(async (client) => {
    const filtro = await filtroOperacionesVisibles(client)
    if (filtro === null) {
      return { filas: [] as { tipo: OperacionesPendientesTipo; total: string }[], error: 'No tienes permiso para ver esto' }
    }

    const { rows: filas } = await client.query<{ tipo: OperacionesPendientesTipo; total: string }>(
      `select o.tipo, count(*) as total
         from operaciones o
        where o.estado = 'abierta' and ${filtro}
        group by o.tipo`
    )

    return { filas, error: null as string | null }
  }, usuarioId)

  if (datos.error) {
    return { conteo: vacio, error: datos.error }
  }

  const conteo = { ...vacio }
  for (const fila of datos.filas) {
    if (TIPOS.includes(fila.tipo)) {
      conteo[fila.tipo] = Number(fila.total)
    }
  }

  return { conteo, error: null }
}

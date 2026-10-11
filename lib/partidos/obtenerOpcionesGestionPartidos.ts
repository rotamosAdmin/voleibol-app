import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'
import type { EntrenadorOpcion, EquipoOpcion, OpcionesGestionPartidos } from '@/lib/partidos/gestionPartidos'

const SIN_OPCIONES: OpcionesGestionPartidos = { equipos: [], entrenadores: [], pabellones: [] }

/**
 * Opciones de «Nuevo partido» y «Gestionar partido» del módulo Partidos de
 * Administración (feature #755; antes las cargaba la ficha de la temporada
 * para `PartidosDeTemporada`). Solo quien tiene `gestionarDeportivo`.
 *
 * Los equipos son los de la temporada activa, con su entrenador principal
 * (valor por defecto del campo "Entrenador", feature #587); ninguno si no
 * hay temporada activa o está cerrada (issue #361) — sin equipos no se
 * ofrece crear ni editar. Es solo la interfaz: `crearPartido`/
 * `actualizarPartido`/`cambiarEstadoPartido` comprueban la temporada
 * cerrada en servidor (`errorTemporadaCerrada`).
 */
export async function obtenerOpcionesGestionPartidos(usuarioId: string | null | undefined): Promise<OpcionesGestionPartidos> {
  if (!usuarioId) return SIN_OPCIONES

  return conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return SIN_OPCIONES

    const { rows: equiposRows } = await client.query<{ id: string; nombre: string; entrenador_principal_id: string | null }>(
      `select eq.id, eq.nombre, eq.entrenador_principal_id
         from equipos eq
         join temporadas t on t.id = eq.temporada_id
        where t.id = temporada_activa_id() and not t.cerrada
        order by eq.nombre`
    )
    const equipos: EquipoOpcion[] = equiposRows.map((e) => ({ id: e.id, nombre: e.nombre, entrenadorPrincipalId: e.entrenador_principal_id }))

    const { rows: entrenadores } = await client.query<EntrenadorOpcion>(
      `select u.id, p.nombre
         from usuarios u
         join personas p on p.id = u.persona_id
         join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
        where u.activo = true
        order by p.nombre`
    )

    const { rows: pabellonesRows } = await client.query<{ id: string; nombre: string }>('select id, nombre from pabellones order by nombre')
    const { rows: canchasRows } = await client.query<{ id: string; nombre: string; pabellon_id: string }>('select id, nombre, pabellon_id from canchas')
    const pabellones = ordenarPabellonesConCanchas(
      pabellonesRows.map((p) => ({ ...p, canchas: canchasRows.filter((c) => c.pabellon_id === p.id).map(({ id, nombre }) => ({ id, nombre })) }))
    )

    return { equipos, entrenadores, pabellones }
  }, usuarioId)
}

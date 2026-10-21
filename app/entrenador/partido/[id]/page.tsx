import { redirect, notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerClubActual } from '@/lib/club'
import PantallaPartido from './PantallaPartido'
import { exigirPermiso } from '@/lib/auth/permisos'

export default async function PaginaPartido({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermiso('accederEntrenador')
  const { id } = await params

  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  // Feature #587: pueden entrar los mismos que pueden reasignarlo
  // (reasignar_partido()) — admin, entrenador asignado, quien lo lleva ahora
  // y el principal o segundo del equipo. La conexión pg no hereda RLS
  // (techdebt #171), así que se acota aquí explícitamente. Los campos de
  // cabecera son los mismos que obtenerProximoPartidoDeportista, para
  // reutilizar CabeceraDetallePartido.
  const datos = await conTransaccion(async (client) => {
    const { rows } = await client.query(
      `select
         p.id, p.rival, p.es_local, p.lugar, p.direccion, p.jornada, p.competicion, p.estado, p.origen,
         p.club_id_externo, p.rival_club_id_externo, p.fecha_por_confirmar,
         p.competicion_id, p.posicion_propia, p.posicion_rival,
         p.balones_entregados, p.todos_devueltos, p.balones_no_devueltos, p.cierre_material_en,
         p.entrenador_id, p.entrenador_real_id,
         e.fecha_hora,
         eq.nombre as equipo_nombre, eq.tipo_liga, eq.categoria,
         eq.entrenador_principal_id, eq.entrenador_secundario_id,
         c.grupo as competicion_grupo, c.tipo_competicion, pc.code as proveedor_code,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre, pa.direccion as pabellon_direccion,
         asp.nombre as entrenador_asignado_nombre, rlp.nombre as entrenador_real_nombre,
         es_admin() as es_admin,
         case when p.es_local and pa.id is not null then balones_disponibles_pabellon(pa.id, p.tipo_balon) end as balones_pabellon
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join competiciones c on c.id = p.competicion_id
       left join proveedores_competicion pc on pc.id = c.proveedor_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = coalesce(ca.pabellon_id, e.pabellon_id)
       left join usuarios asu on asu.id = p.entrenador_id
       left join personas asp on asp.id = asu.persona_id
       left join usuarios rlu on rlu.id = p.entrenador_real_id
       left join personas rlp on rlp.id = rlu.persona_id
       where p.id = $1
         and (
           es_admin()
           or p.entrenador_id = $2 or p.entrenador_real_id = $2
           or eq.entrenador_principal_id = $2 or eq.entrenador_secundario_id = $2
         )`,
      [id, usuarioId]
    )
    if (!rows[0]) return null

    const { rows: entrenadores } = await client.query<{ id: string; nombre: string }>('select * from entrenadores_activos()')
    return { fila: rows[0], entrenadores }
  }, usuarioId)

  if (!datos) notFound()
  const { fila, entrenadores } = datos

  return (
    <PantallaPartido
      partido={{
        id: fila.id,
        estado: fila.estado,
        esLocal: fila.es_local,
        balonesEntregados: fila.balones_entregados,
        todosDevueltos: fila.todos_devueltos,
        balonesNoDevueltos: fila.balones_no_devueltos,
        cierreMaterial: fila.cierre_material_en !== null,
        balonesPabellon: fila.balones_pabellon,
        entrenadorAsignadoId: fila.entrenador_id,
        entrenadorAsignadoNombre: fila.entrenador_asignado_nombre,
        entrenadorRealId: fila.entrenador_real_id,
        entrenadorRealNombre: fila.entrenador_real_nombre,
        cabecera: {
          id: fila.id,
          fechaHora: fila.fecha_hora,
          fechaPorConfirmar: fila.fecha_por_confirmar,
          equipoNombre: fila.equipo_nombre,
          rival: fila.rival,
          esLocal: fila.es_local,
          pabellonNombre: fila.es_local ? fila.pabellon_nombre : null,
          pabellonDireccion: fila.es_local ? fila.pabellon_direccion : null,
          canchaNombre: fila.es_local ? fila.cancha_nombre : null,
          lugar: fila.lugar,
          direccion: fila.direccion,
          tipoLiga: fila.tipo_liga,
          // Un partido manual no tiene competición enlazada: su texto libre
          // (`partidos.competicion`) hace de tipo, para no perderlo.
          tipoCompeticion: fila.tipo_competicion ?? fila.competicion,
          categoria: fila.categoria,
          competicionGrupo: fila.competicion_grupo,
          jornada: fila.jornada,
          origen: fila.origen,
          clubIdExterno: fila.club_id_externo,
          rivalClubIdExterno: fila.rival_club_id_externo,
          proveedorCode: fila.proveedor_code,
          competicionId: fila.competicion_id,
          posicionPropia: fila.posicion_propia,
          posicionRival: fila.posicion_rival,
        },
      }}
      entrenadores={entrenadores}
      usuarioId={usuarioId}
      // Tras reasignarlo, ¿sigue pudiendo entrar quien lo reasigna? Lo
      // mantienen siempre el admin y el principal/segundo del equipo.
      accesoPermanente={
        fila.es_admin || fila.entrenador_principal_id === usuarioId || fila.entrenador_secundario_id === usuarioId
      }
      esAdmin={fila.es_admin}
      nombreClub={(await obtenerClubActual()).nombre}
    />
  )
}

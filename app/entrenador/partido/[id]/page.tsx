import { redirect, notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerClubActual } from '@/lib/club'
import { obtenerEntrenadoresActivos } from '@/lib/entrenador/listaEntrenadores'
import { obtenerPartidoDeEntrenador } from '@/lib/partidos/detallePartidoEntrenador'
import { conResultadoMarcador, obtenerResultadosMarcador } from '@/lib/marcador/resultado'
import PantallaPartido from './PantallaPartido'
import { exigirPermiso } from '@/lib/auth/permisos'

export default async function PaginaPartido({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermiso('accederEntrenador')
  const { id } = await params

  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const datos = await conTransaccion(async (client) => {
    const fila = await obtenerPartidoDeEntrenador(client, id, usuarioId)
    if (!fila) return null
    return {
      fila,
      entrenadores: await obtenerEntrenadoresActivos(client),
      marcador: (await obtenerResultadosMarcador(client, [id])).get(id),
    }
  }, usuarioId)

  if (!datos) notFound()
  const { fila, entrenadores, marcador } = datos

  return (
    <PantallaPartido
      partido={{
        id: fila.id,
        estado: fila.estado,
        esLocal: fila.es_local,
        // Feature #1110: el oficial no se enseña aquí, solo el provisional mientras no llega.
        marcador: conResultadoMarcador(
          { estado: fila.estado, esLocal: fila.es_local, setsFavor: null, setsContra: null, detalleSets: null },
          marcador
        ),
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
          equipoId: fila.equipo_id,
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

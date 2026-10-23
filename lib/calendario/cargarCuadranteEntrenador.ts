import { conTransaccion } from '@/lib/db/conTransaccion'
import { huecoLibreDeSesion, huecoLibreEnCancha } from '@/lib/db/huecoLibre'
import { obtenerEntrenadoresActivos } from '@/lib/entrenador/listaEntrenadores'
import { construirFechaHora } from '@/lib/zonaHoraria'
import { obtenerPartidosSemanaCuadrante, obtenerPuntualesCuadrante } from './lecturasCuadrante'
import { mapaNombresEntrenadores, obtenerHorariosYEstadoReal, obtenerPabellonesConCanchas } from './construirSemanaCuadrante'
import type { PartidoCuadranteEntrenador } from './entradasCuadranteEntrenador'
import { DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS } from '@/lib/duracionEntrenamiento'

/**
 * Todo lo que lee el Cuadrante del entrenador para una semana, en una sola
 * transacción: horarios con su estado real, puntuales, partidos, nombres de
 * entrenadores y si queda hueco libre para «Deshacer» una cancelación.
 */
export async function cargarCuadranteEntrenador(args: { usuarioId: string; zona: string; inicioSemana: string; finSemana: string }) {
  const { usuarioId, zona, inicioSemana, finSemana } = args
  return conTransaccion(async (client) => {
    const puntuales = await obtenerPuntualesCuadrante(client, inicioSemana, finSemana)

    const entrenadoresFiltro = await obtenerEntrenadoresActivos(client)

    const pabellonesFiltroSinOrdenar = await obtenerPabellonesConCanchas(client)

    const { horarios, ocurrenciasCanceladas, sesionesMaterializadas } = await obtenerHorariosYEstadoReal(client, {
      zona,
      inicioSemana,
      finSemana,
      usuarioId,
      filtrarVisibilidadEntrenador: true,
    })

    // Issue #476: los partidos de la semana se ven sin filtrar por
    // entrenador, igual que el resto del Cuadrante (horarios_planificados
    // no filtra por entrenador — cualquiera tiene acceso a todo el club).
    // Antes (issue #348) replicaba a mano la policy real de SELECT de
    // "partidos" (entrenador_id = app_current_user_id() o admin), pero esa
    // restricción no corresponde en esta pantalla — sigue viva para
    // "Tus partidos" (issue #347, app/entrenador/partido/page.tsx), donde sí
    // aplica. conTransaccion no hereda RLS (techdebt #171).
    const partidosRows = await obtenerPartidosSemanaCuadrante(client, { zona, inicioSemana, finSemana })
    const partidos: PartidoCuadranteEntrenador[] = partidosRows.map((p) => ({
      id: p.id,
      rival: p.rival,
      es_local: p.es_local,
      lugar: p.lugar,
      jornada: p.jornada,
      competicion: p.competicion,
      estado: p.estado,
      entrenador_id: p.entrenador_id,
      fecha_hora: p.fecha_hora,
      duracion_minutos: p.duracion_minutos,
      equipos: {
        nombre: p.equipo_nombre, tipo_liga: p.equipo_tipo_liga, categoria: p.equipo_categoria,
      },
      canchas: { id: p.cancha_id, nombre: p.cancha_nombre, pabellones: { id: p.pabellon_id, nombre: p.pabellon_nombre }, ocupadas: p.canchas_ocupadas },
    }))

    // El nombre de cada entrenador implicado (principal/secundario del
    // equipo, habitual del horario, o real de la sesión/puntual ya
    // materializada) no se puede pedir con un join embebido a "usuarios"
    // desde la sesión de un entrenador cualquiera: la policy de SELECT de
    // esa tabla solo deja ver la fila propia (o todas si es admin), así que
    // el join devolvía null — "Sin asignar" — para cualquiera que no fuera
    // precisamente esa persona. nombres_usuarios() (SECURITY DEFINER)
    // expone solo id+nombre, sin ese límite, igual que ya hace
    // entrenadores_activos() para los selectores de reasignación. Se piden
    // de una vez todos los ids que puedan hacer falta para calcular el rol
    // (issue #71: los cuadrantes mostraban siempre el entrenador principal
    // DEL EQUIPO, nunca el entrenador real del horario o de la sesión en
    // concreto — dos conceptos distintos que pueden divergir, ver
    // "Entrenador temporal" en app/entrenador/page.tsx).
    const idsEntrenadores = [
      ...horarios.flatMap((h) => [
        h.equipos?.entrenador_principal_id,
        h.equipos?.entrenador_secundario_id,
        h.entrenador_habitual_id,
      ]),
      ...sesionesMaterializadas.map((s) => s.entrenador_real_id),
      ...puntuales.flatMap((p) => [
        p.equipo_entrenador_principal_id,
        p.equipo_entrenador_secundario_id,
        p.entrenador_real_id,
      ]),
      ...partidos.map((p) => p.entrenador_id),
    ]
    const nombrePorEntrenadorId = await mapaNombresEntrenadores(client, idsEntrenadores)

    // "Deshacer" solo se ofrece mientras nadie más haya ocupado el hueco —
    // mismo criterio que en la lista de hoy y en la pantalla de sesión (ver
    // issue #4). Se calcula aquí, de una vez, para no lanzar una consulta por
    // fila al renderizar. Secuencial (no Promise.all): una única conexión
    // `pg` no admite consultas concurrentes sobre el mismo `client`.
    const idsCanceladosMaterializados = [
      ...sesionesMaterializadas.filter((s) => s.estado === 'cancelada').map((s) => s.id),
      ...puntuales.filter((p) => p.estado === 'cancelada').map((p) => p.id),
    ]
    const huecoLibrePorSesion = new Map<string, boolean>()
    for (const id of idsCanceladosMaterializados) {
      huecoLibrePorSesion.set(id, await huecoLibreDeSesion(client, id))
    }

    const huecoLibrePorOcurrencia = new Map<string, boolean>()
    for (const o of ocurrenciasCanceladas) {
      const horario = horarios.find((h) => h.id === o.horario_planificado_id)
      if (!horario) continue
      const fechaHoraISO = construirFechaHora(zona, o.fecha, horario.hora_inicio.slice(0, 5))
      huecoLibrePorOcurrencia.set(
        `${o.horario_planificado_id}_${o.fecha}`,
        await huecoLibreEnCancha(client, horario.canchas.id, fechaHoraISO, horario.duracion_minutos ?? DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS)
      )
    }

    return {
      pabellonesFiltroSinOrdenar, horarios, ocurrenciasCanceladas, sesionesMaterializadas, partidos,
      puntuales, entrenadoresFiltro, nombrePorEntrenadorId, huecoLibrePorSesion, huecoLibrePorOcurrencia,
    }
  }, usuarioId)
}

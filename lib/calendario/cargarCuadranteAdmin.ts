import { conLecturasAgrupadas, conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerIncidenciasDeSesiones } from '@/lib/db/incidenciasDeSesiones'
import { obtenerEntrenadoresActivos, type EntrenadorOpcion } from '@/lib/entrenador/listaEntrenadores'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerPartidosSemanaCuadrante, obtenerPuntualesSemanaAdmin } from './lecturasCuadrante'
import { mapaNombresEntrenadores, obtenerHorariosYEstadoReal, obtenerPabellonesConCanchas } from './construirSemanaCuadrante'
import type { HorarioSemana, OcurrenciaCancelada, SesionMaterializada } from './tiposSemanaCuadrante'
import type { PartidoCuadranteAdmin, PuntualCuadranteAdmin } from './entradasCuadranteAdmin'

export type DatosCuadranteAdmin = {
  pabellonesFiltroSinOrdenar: Awaited<ReturnType<typeof obtenerPabellonesConCanchas>>
  horarios: HorarioSemana[]
  puntuales: PuntualCuadranteAdmin[]
  partidos: PartidoCuadranteAdmin[]
  ocurrenciasCanceladas: OcurrenciaCancelada[]
  sesionesMaterializadas: SesionMaterializada[]
  nombrePorEntrenadorId: Map<string, string>
  error: { message: string } | null
}

const DATOS_VACIOS: Omit<DatosCuadranteAdmin, 'nombrePorEntrenadorId' | 'error'> = {
  pabellonesFiltroSinOrdenar: [], horarios: [], puntuales: [], partidos: [],
  ocurrenciasCanceladas: [], sesionesMaterializadas: [],
}

/**
 * Las lecturas del Cuadrante de Admin en una sola transacción (techdebt #899):
 * entrenadores para el filtro y todo lo de la semana. Sin sesión, vacío; sin
 * permiso, vacío con el error.
 */
export async function cargarCuadranteAdmin(args: {
  usuarioId: string | null
  zona: string
  inicioSemana: string
  finSemana: string
}): Promise<[EntrenadorOpcion[], DatosCuadranteAdmin]> {
  const { usuarioId, zona, inicioSemana, finSemana } = args
  if (!usuarioId) return [[], { ...DATOS_VACIOS, nombrePorEntrenadorId: new Map<string, string>(), error: null }]

  return conLecturasAgrupadas(
    () =>
      Promise.all([
        conTransaccion(obtenerEntrenadoresActivos, usuarioId),
        conTransaccion(async (client): Promise<DatosCuadranteAdmin> => {
          if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) {
            return {
              ...DATOS_VACIOS,
              nombrePorEntrenadorId: new Map<string, string>(),
              error: { message: 'Solo un administrador puede ver esto' },
            }
          }

          const pabellonesFiltroSinOrdenar = await obtenerPabellonesConCanchas(client)

          const semana = { zona, inicioSemana, finSemana }
          const puntualesRows = await obtenerPuntualesSemanaAdmin(client, semana)
          const incidenciasPuntuales = await obtenerIncidenciasDeSesiones(client, puntualesRows.map((s) => s.id))
          const puntuales: PuntualCuadranteAdmin[] = puntualesRows.map((s) => ({
            id: s.id,
            fecha_hora: s.fecha_hora,
            duracion_minutos: s.duracion_minutos,
            balones_perdidos: s.balones_perdidos,
            estado: s.estado,
            motivo_cancelacion: s.motivo_cancelacion,
            entrenador_real_id: s.entrenador_real_id,
            equipos: {
              id: s.equipo_id, nombre: s.equipo_nombre, tipo_liga: s.equipo_tipo_liga, categoria: s.equipo_categoria, temporada_id: s.equipo_temporada_id,
              entrenador_principal_id: s.equipo_entrenador_principal_id, entrenador_secundario_id: s.equipo_entrenador_secundario_id,
            },
            canchas: { id: s.cancha_id, nombre: s.cancha_nombre, pabellones: { id: s.pabellon_id, nombre: s.pabellon_nombre } },
            incidencias: incidenciasPuntuales.filter((i) => i.sesion_id === s.id).map((i) => ({ id: i.id, estado: i.estado })),
          }))

          // Issue #348: partidos de la semana, mismo rango que "puntuales" —
          // se filtran por mostrarPartidos más abajo, al construir
          // entradasDelDia, no aquí (mismo criterio que el resto de filtros
          // de esta página, todos post-consulta).
          const partidosRows = await obtenerPartidosSemanaCuadrante(client, semana)
          const partidos: PartidoCuadranteAdmin[] = partidosRows.map((p) => ({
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
              id: p.equipo_id, nombre: p.equipo_nombre, tipo_liga: p.equipo_tipo_liga, categoria: p.equipo_categoria,
            },
            canchas: { id: p.cancha_id, nombre: p.cancha_nombre, pabellones: { id: p.pabellon_id, nombre: p.pabellon_nombre }, ocupadas: p.canchas_ocupadas },
          }))

          const { horarios, ocurrenciasCanceladas, sesionesMaterializadas } = await obtenerHorariosYEstadoReal(client, {
            zona,
            inicioSemana,
            finSemana,
          })

          // El nombre de cada entrenador implicado (principal/secundario del
          // equipo, habitual del horario, o real de la sesión/puntual ya
          // materializada) se resuelve con nombres_usuarios() en vez de un join
          // embebido a "usuarios" — mismo criterio que app/entrenador/cuadrante
          // (aquí no haría falta por RLS, admin ya tiene acceso completo, pero se
          // mantiene la misma lógica de cálculo de rol en ambas pantallas, issue
          // #71: antes se mostraba siempre el entrenador principal DEL EQUIPO,
          // nunca el entrenador real del horario o de la sesión en concreto).
          const idsEntrenadores = [
            ...horarios.flatMap((h) => [
              h.equipos?.entrenador_principal_id,
              h.equipos?.entrenador_secundario_id,
              h.entrenador_habitual_id,
            ]),
            ...sesionesMaterializadas.map((s) => s.entrenador_real_id),
            ...puntuales.flatMap((p) => [
              p.equipos?.entrenador_principal_id,
              p.equipos?.entrenador_secundario_id,
              p.entrenador_real_id,
            ]),
            ...partidos.map((p) => p.entrenador_id),
          ]
          const nombrePorEntrenadorId = await mapaNombresEntrenadores(client, idsEntrenadores)

          return {
            pabellonesFiltroSinOrdenar, horarios, puntuales, partidos, ocurrenciasCanceladas, sesionesMaterializadas,
            nombrePorEntrenadorId,
            error: null,
          }
        }, usuarioId),
      ]),
    usuarioId
  )
}

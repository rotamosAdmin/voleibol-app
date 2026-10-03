import { obtenerFichaDeportista } from '@/lib/deportista/obtenerFichaDeportista'
import { obtenerClasificaciones, type ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'
import { obtenerResultados, type ResultadosDeEquipo } from '@/lib/competiciones/obtenerResultados'
import { obtenerProximoEntrenamientoDeportista, type ProximoEntrenamientoDeportista } from './obtenerProximoEntrenamientoDeportista'
import { obtenerProximoPartidoDeportista, type ProximoPartidoDeportista } from './obtenerProximoPartidoDeportista'
import { obtenerMensajeEntrenadorDeportista, type MensajeEntrenadorDeportista } from './obtenerMensajeEntrenadorDeportista'
import { obtenerMiEquipoDeportista, type MiEquipoDeportista } from './obtenerMiEquipoDeportista'

export type DashboardDeportista = {
  nombre: string
  equipos: { id: string; nombre: string }[]
  proximoEntrenamiento: ProximoEntrenamientoDeportista | null
  proximoPartido: ProximoPartidoDeportista | null
  clasificaciones: ClasificacionDeEquipo[]
  resultados: ResultadosDeEquipo[]
  mensajeEntrenador: MensajeEntrenadorDeportista | null
  miEquipo: MiEquipoDeportista | null
}

/**
 * Punto de entrada único del dashboard del deportista (issue #432,
 * `getPlayerDashboard`, épica #430) — resuelve la ficha (equipos con alta
 * activa vía `obtenerFichaDeportista`, issue #250) y lanza el resto de
 * bloques en paralelo (`Promise.all`, mismo patrón que `app/admin/page.tsx`
 * del Resumen, issue #385): ninguno depende del resultado de otro.
 *
 * Sin JSX (mismo criterio que `lib/calendario/obtenerSemanaEntrenamientos.ts`):
 * el renderizado pertenece a las features de interfaz de la propia épica.
 * `getWeeklySchedule`/`getTeamMatches` no forman parte de este bundle
 * porque alimentan pantallas/parámetros propios (semana concreta, "ver
 * todos"), igual que `/deportista/calendario` y `/entrenador/partido` son
 * rutas separadas de `/deportista`.
 */
export async function obtenerDashboardDeportista(usuarioId: string, personaId: string): Promise<DashboardDeportista | null> {
  const ficha = await obtenerFichaDeportista(personaId, usuarioId)
  if (!ficha) return null

  const equipoIds = ficha.equipos.map((e) => e.id)

  const [proximoEntrenamiento, proximoPartido, clasificaciones, resultados, mensajeEntrenador, miEquipo] = await Promise.all([
    obtenerProximoEntrenamientoDeportista(equipoIds, usuarioId),
    obtenerProximoPartidoDeportista(equipoIds, usuarioId),
    obtenerClasificaciones(equipoIds, usuarioId),
    obtenerResultados(equipoIds, usuarioId),
    obtenerMensajeEntrenadorDeportista(equipoIds, usuarioId),
    obtenerMiEquipoDeportista(equipoIds, personaId, usuarioId),
  ])

  return {
    nombre: ficha.nombre,
    equipos: ficha.equipos.map((e) => ({ id: e.id, nombre: e.nombre })),
    proximoEntrenamiento,
    proximoPartido,
    clasificaciones,
    resultados,
    mensajeEntrenador,
    miEquipo,
  }
}

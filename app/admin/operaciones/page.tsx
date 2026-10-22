import { conTransaccion } from '@/lib/db/conTransaccion'
import { textoContraRival } from '@/lib/partidos/descanso'
import { exigirPermiso, puede } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { detectarAlertasEntrenamientoInsuficiente } from '@/lib/operaciones/detectarAlertasEntrenamientoInsuficiente'
import { detectarAlertasInvitacionNoAceptada } from '@/lib/operaciones/detectarAlertasInvitacionNoAceptada'
import { obtenerConfiguracionAlertas, type ConfiguracionAlerta } from '@/lib/operaciones/configuracionAlertas'
import { filtroOperacionesVisibles } from '@/lib/operaciones/visibilidad'
import { obtenerOperacionesVisibles, obtenerResponsablesDisponibles } from '@/lib/operaciones/bandejaOperaciones'
import OperacionesExplorer, { type OperacionRow, type ResponsableDisponible } from './OperacionesExplorer'

/**
 * Bandeja central de Operaciones (issue #333, Fase 4 del análisis #239) —
 * unifica incidencia/tarea/alerta/solicitud sobre la cabecera "operaciones"
 * (issue #331), sustituyendo por completo a la antigua `/admin/incidencias`
 * (decisión del usuario: un único elemento de menú, no uno por tipo de
 * operación — la gestión de incidencias, con fotos y subtipo incluidos,
 * vive ya aquí). Filas tipo 'incidencia' llegan sincronizadas desde
 * "incidencias" vía trigger (issue #332); tipo 'tarea' (issue #334) se
 * inserta ya directamente aquí desde `crearTarea()`; tipo 'solicitud' (issue
 * #335) desde `crearSolicitud()`; tipo 'alerta' (issue #336) se genera aquí
 * mismo, bajo demanda, justo antes de leer — sin `schedule` (cron) hasta
 * desplegar a Vercel (#571), cargar la bandeja es el único momento
 * viable hoy para recalcularla.
 */
export default async function PaginaOperaciones({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  // Feature #603/#604: el director técnico y el responsable de material
  // entran con `accederOperaciones` y solo ven las operaciones que les
  // afectan (lib/operaciones/visibilidad.ts).
  const identidad = await exigirPermiso('accederOperaciones')
  const puedeAdministrar = puede(identidad, 'gestionarClub')
  // Feature #646: generar la contraseña temporal de una solicitud de
  // restablecimiento es gestión de personas, no de operaciones.
  const puedeGestionarPersonas = puede(identidad, 'gestionarPersonas')
  const { tipo } = await searchParams
  const usuarioId = await obtenerUsuarioActual()

  const datos = usuarioId
    ? await conTransaccion(async (client) => {
        const filtro = await filtroOperacionesVisibles(client)
        if (filtro === null) {
          return { operaciones: [] as OperacionRow[], responsables: [] as ResponsableDisponible[], configuracionAlertas: [] as ConfiguracionAlerta[], error: 'No tienes permiso para ver esto' }
        }

        await detectarAlertasEntrenamientoInsuficiente(client)
        await detectarAlertasInvitacionNoAceptada(client)
        const configuracionAlertas = await obtenerConfiguracionAlertas(client)

        const rows = await obtenerOperacionesVisibles(client, filtro)

        const operaciones: OperacionRow[] = rows.map((fila) => {
          let contexto = '—'
          if (fila.persona_nombre) {
            contexto = fila.persona_nombre
          } else if (fila.equipo_nombre) {
            contexto = fila.equipo_nombre
          } else if (fila.sesion_equipo_nombre) {
            contexto = `${fila.sesion_equipo_nombre} · ${fila.sesion_pabellon_nombre ?? ''}${fila.sesion_cancha_nombre ? ' · ' + fila.sesion_cancha_nombre : ''} (entrenamiento)`
          } else if (fila.partido_equipo_nombre) {
            contexto = `${textoContraRival(fila.partido_equipo_nombre, fila.partido_rival)} (partido)`
          } else if (fila.general_pabellon_nombre) {
            contexto = `${fila.general_pabellon_nombre}${fila.general_cancha_nombre ? ' · ' + fila.general_cancha_nombre : ''}`
          } else if (fila.creador_nombre) {
            // Tarea (issue #334): sin objeto relacionado propio — a
            // diferencia de incidencia, no tiene por qué venir de una
            // sesión/partido/pabellón. El "quién la crea" del issue se
            // muestra aquí, reutilizando el mismo hueco de contexto.
            contexto = `Creada por ${fila.creador_nombre}`
          }

          return {
            id: fila.id,
            tipo: fila.tipo,
            estado: fila.estado,
            prioridad: fila.prioridad,
            areaResponsable: fila.area_responsable,
            responsableId: fila.responsable_id,
            responsableNombre: fila.responsable_nombre,
            creadorNombre: fila.creador_nombre,
            fechaHora: fila.fecha_hora,
            descripcion: fila.descripcion,
            contexto,
            resueltaEn: fila.resuelta_en,
            resueltaPorNombre: fila.resuelta_por_nombre,
            incidenciaSubtipo: fila.incidencia_subtipo,
            tieneFoto: fila.tiene_foto === true,
            fotoError: fila.foto_error,
            contrasenaTemporalDisponible: puedeGestionarPersonas && fila.es_solicitud_restablecimiento === true,
          }
        })

        const responsablesRows = await obtenerResponsablesDisponibles(client)

        return { operaciones, responsables: responsablesRows, configuracionAlertas, error: null as string | null }
      }, usuarioId)
    : { operaciones: [] as OperacionRow[], responsables: [] as ResponsableDisponible[], configuracionAlertas: [] as ConfiguracionAlerta[], error: 'No autenticado' }

  return <OperacionesExplorer operacionesIniciales={datos.operaciones} responsablesDisponibles={datos.responsables} error={datos.error} tipoInicial={tipo} configuracionAlertas={datos.configuracionAlertas} puedeAdministrar={puedeAdministrar} />
}

import { conTransaccion } from '@/lib/db/conTransaccion'
import { textoContraRival } from '@/lib/partidos/descanso'
import { exigirPermiso, puede } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { detectarAlertasEntrenamientoInsuficiente } from '@/lib/operaciones/detectarAlertasEntrenamientoInsuficiente'
import { detectarAlertasInvitacionNoAceptada } from '@/lib/operaciones/detectarAlertasInvitacionNoAceptada'
import { obtenerConfiguracionAlertas, type ConfiguracionAlerta } from '@/lib/operaciones/configuracionAlertas'
import { filtroOperacionesVisibles } from '@/lib/operaciones/visibilidad'
import { condicionSolicitudRestablecimiento } from '@/lib/operaciones/solicitudRestablecimiento'
import OperacionesExplorer, { type OperacionRow, type ResponsableDisponible } from './OperacionesExplorer'

// fecha_hora/resuelta_en (timestamptz) llegan como texto — lib/db/pool.ts.
type FilaOperacion = {
  id: string
  tipo: OperacionRow['tipo']
  estado: OperacionRow['estado']
  prioridad: string | null
  area_responsable: string
  responsable_id: string | null
  fecha_hora: string
  descripcion: string | null
  resuelta_en: string | null
  responsable_nombre: string | null
  creador_nombre: string | null
  resuelta_por_nombre: string | null
  persona_nombre: string | null
  equipo_nombre: string | null
  sesion_equipo_nombre: string | null
  sesion_cancha_nombre: string | null
  sesion_pabellon_nombre: string | null
  partido_rival: string | null
  partido_equipo_nombre: string | null
  general_pabellon_nombre: string | null
  general_cancha_nombre: string | null
  incidencia_subtipo: string | null
  tiene_foto: boolean | null
  foto_error: string | null
  es_solicitud_restablecimiento: boolean | null
}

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

        const { rows } = await client.query<FilaOperacion>(
          `select
             o.id, o.tipo, o.estado, o.prioridad, o.area_responsable, o.responsable_id, o.fecha_hora, o.descripcion,
             o.resuelta_en,
             respp.nombre as responsable_nombre,
             creap.nombre as creador_nombre,
             resp2.nombre as resuelta_por_nombre,
             pp.nombre as persona_nombre,
             eq.nombre as equipo_nombre,
             seq.nombre as sesion_equipo_nombre, sca.nombre as sesion_cancha_nombre, spa.nombre as sesion_pabellon_nombre,
             pa.rival as partido_rival, peq.nombre as partido_equipo_nombre,
             gpa.nombre as general_pabellon_nombre, gca.nombre as general_cancha_nombre,
             i.tipo as incidencia_subtipo, i.foto_ruta is not null as tiene_foto, i.foto_error,
             (o.estado = 'abierta' and ${condicionSolicitudRestablecimiento('o')}) as es_solicitud_restablecimiento
           from operaciones o
           left join usuarios respu on respu.id = o.responsable_id
           left join personas respp on respp.id = respu.persona_id
           left join usuarios creau on creau.id = o.creador_id
           left join personas creap on creap.id = creau.persona_id
           left join usuarios resu2 on resu2.id = o.resuelta_por
           left join personas resp2 on resp2.id = resu2.persona_id
           left join personas pp on pp.id = o.persona_id
           left join equipos eq on eq.id = o.equipo_id
           left join sesiones s on s.id = o.sesion_id
           left join eventos se on se.id = s.evento_id
           left join equipos seq on seq.id = se.equipo_id
           left join canchas sca on sca.id = se.cancha_id
           left join pabellones spa on spa.id = coalesce(sca.pabellon_id, se.pabellon_id)
           left join partidos pa on pa.id = o.partido_id
           left join eventos pae on pae.id = pa.evento_id
           left join equipos peq on peq.id = pae.equipo_id
           left join pabellones gpa on gpa.id = o.pabellon_id
           left join canchas gca on gca.id = o.cancha_id
           -- Solo para tipo='incidencia': operaciones.id == incidencias.id
           -- (crear_operacion_para_incidencia() los iguala al crear la
           -- fila) — foto_ruta/foto_error y el subtipo fino (red/poste/...)
           -- no tienen equivalente en "operaciones" (docs/DATABASE.md).
           left join incidencias i on i.id = o.id
           where ${filtro}
           order by o.fecha_hora desc`
        )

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

        // El selector de responsable ofrece las personas con acceso real a
        // la bandeja: admins y, desde la feature #603, directores técnicos y,
        // desde la #604, responsables de material (una operación asignada a
        // uno pasa a ser visible para todos los de su rol).
        const { rows: responsablesRows } = await client.query<ResponsableDisponible>(
          `select distinct u.id, p.nombre
             from usuarios u
             join personas p on p.id = u.persona_id
             join persona_roles pr on pr.persona_id = p.id and pr.rol in ('admin', 'director_tecnico', 'responsable_material')
            where u.activo = true
            order by p.nombre`
        )

        return { operaciones, responsables: responsablesRows, configuracionAlertas, error: null as string | null }
      }, usuarioId)
    : { operaciones: [] as OperacionRow[], responsables: [] as ResponsableDisponible[], configuracionAlertas: [] as ConfiguracionAlerta[], error: 'No autenticado' }

  return <OperacionesExplorer operacionesIniciales={datos.operaciones} responsablesDisponibles={datos.responsables} error={datos.error} tipoInicial={tipo} configuracionAlertas={datos.configuracionAlertas} puedeAdministrar={puedeAdministrar} />
}

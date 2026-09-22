import { conTransaccion } from '@/lib/db/conTransaccion'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { fechaHoyEnZonaClub, construirFechaHora } from '@/lib/zonaHoraria'
import { coloresTipoLiga } from '@/lib/clasificacionEquipos'
import { etiquetaMotivoCancelacion } from '@/lib/motivosCancelacion'
import { rolEntrenadorEquipo } from '@/lib/rolEntrenador'
import StatusBadge from '@/components/ui/StatusBadge'
import TrainingCard from '@/components/ui/TrainingCard'
import type { CuadranteDia } from '@/components/ui/DiaColumnaCuadrante'

const NOMBRES_DIA_CORTO = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

function aMinutos(horaHHMM: string): number {
  const [h, m] = horaHHMM.split(':').map(Number)
  return h * 60 + m
}

function minutosAHora(totalMinutos: number): string {
  const minutosEnDia = ((totalMinutos % 1440) + 1440) % 1440
  const horas = Math.floor(minutosEnDia / 60)
  const minutos = minutosEnDia % 60
  return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`
}

export function sumarDias(fechaISO: string, n: number): string {
  const d = new Date(`${fechaISO}T12:00:00`)
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

export function lunesDeLaSemana(fechaISO: string): string {
  const d = new Date(`${fechaISO}T12:00:00`)
  const diasDesdeElLunes = (d.getDay() + 6) % 7
  return sumarDias(fechaISO, -diasDesdeElLunes)
}

/**
 * Semana de entrenamientos (solo lectura, sin acciones) para uno o varios
 * equipos — compartido por `/jugador/calendario` (equipos propios) y
 * `/familia/calendario` (equipos de los hijos vinculados). Misma
 * construcción que `app/entrenador/cuadrante`: la semana se arma desde
 * `horarios_planificados` (el patrón recurrente, disponible siempre) y se
 * superpone el estado real (cancelado, entrenador real) desde `eventos`
 * cuando ya existe sesión materializada — las sesiones solo se generan para
 * HOY y cuando el entrenador visita su Inicio (`lib/generarSesiones.ts`), así
 * que los días futuros nunca tienen fila propia todavía. Sin `acciones`
 * (cancelar/deshacer) ni cálculo de hueco libre: eso sigue siendo exclusivo
 * de admin/entrenador (issue #328, alcance de la fase).
 */
export async function obtenerSemanaEntrenamientos(
  equipoIds: string[],
  inicioSemana: string,
  usuarioId?: string
): Promise<{ dias: CuadranteDia[]; error: string | null }> {
  if (equipoIds.length === 0) {
    return { dias: [], error: null }
  }

  const supabase = await crearClienteSupabaseServidor()
  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const finSemana = sumarDias(inicioSemana, 6)
  const diasDeLaSemana = Array.from({ length: 7 }, (_, i) => sumarDias(inicioSemana, i))

  const { data: puntualesSinFiltrar, error: errorPuntuales } = await supabase.rpc('cuadrante_entrenamientos_puntuales', {
    p_desde: inicioSemana,
    p_hasta: finSemana,
  })
  const puntuales = (puntualesSinFiltrar ?? []).filter((p: any) => equipoIds.includes(p.equipo_id))

  const { horarios, ocurrenciasCanceladas, sesionesMaterializadas, error: errorHorarios } = await conTransaccion(
    async (client) => {
      const { rows: horariosRows } = await client.query(
        `select
           h.id, h.dia_semana, h.hora_inicio, h.duracion_minutos, h.vigente_desde, h.vigente_hasta, h.entrenador_habitual_id, h.fusionado_con_id,
           eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga, eq.categoria as equipo_categoria,
           eq.entrenador_principal_id as equipo_entrenador_principal_id, eq.entrenador_secundario_id as equipo_entrenador_secundario_id,
           ca.id as cancha_id, ca.nombre as cancha_nombre, pa.id as pabellon_id, pa.nombre as pabellon_nombre
         from horarios_planificados h
         join equipos eq on eq.id = h.equipo_id
         left join canchas ca on ca.id = h.cancha_id
         left join pabellones pa on pa.id = ca.pabellon_id
         where h.equipo_id = any($1::uuid[])`,
        [equipoIds]
      )
      const horarios = horariosRows.map((h: any) => ({
        id: h.id,
        dia_semana: h.dia_semana,
        hora_inicio: h.hora_inicio,
        duracion_minutos: h.duracion_minutos,
        vigente_desde: h.vigente_desde,
        vigente_hasta: h.vigente_hasta,
        entrenador_habitual_id: h.entrenador_habitual_id,
        fusionado_con_id: h.fusionado_con_id,
        equipos: {
          nombre: h.equipo_nombre, tipo_liga: h.equipo_tipo_liga, categoria: h.equipo_categoria,
          entrenador_principal_id: h.equipo_entrenador_principal_id, entrenador_secundario_id: h.equipo_entrenador_secundario_id,
        },
        canchas: { id: h.cancha_id, nombre: h.cancha_nombre, pabellones: { id: h.pabellon_id, nombre: h.pabellon_nombre } },
      }))

      const horarioIds = horarios.map((h) => h.id)

      const { rows: ocurrenciasCanceladas } = horarioIds.length > 0
        ? await client.query(
            'select horario_planificado_id, fecha, motivo from horarios_ocurrencias_canceladas where horario_planificado_id = any($1::uuid[]) and fecha >= $2 and fecha <= $3',
            [horarioIds, inicioSemana, finSemana]
          )
        : { rows: [] as any[] }

      // Fusión (issue #261) aparte: aquí no hay policy de RLS que limitar (no
      // hay acciones), así que se lee directamente el estado/motivo/entrenador
      // real de todas las sesiones materializadas de estos horarios.
      const { rows: sesionesMaterializadas } = horarioIds.length > 0
        ? await client.query(
            `select s.id, s.estado, e.motivo_cancelacion, e.horario_planificado_id, e.fecha_hora, s.entrenador_real_id, e.duracion_minutos
             from sesiones s
             join eventos e on e.id = s.evento_id
             where e.horario_planificado_id = any($1::uuid[])
               and e.fecha_hora >= $2 and e.fecha_hora < $3`,
            [horarioIds, construirFechaHora(inicioSemana, '00:00'), construirFechaHora(sumarDias(finSemana, 1), '00:00')]
          )
        : { rows: [] as any[] }

      return { horarios, ocurrenciasCanceladas, sesionesMaterializadas, error: null as { message: string } | null }
    },
    usuarioId
  )

  const motivoOcurrenciaPorClave = new Map(
    (ocurrenciasCanceladas ?? []).map((o: any) => [`${o.horario_planificado_id}_${o.fecha}`, o.motivo])
  )
  const sesionesPorOcurrencia = new Map(
    (sesionesMaterializadas ?? []).map((s: any) => [`${s.horario_planificado_id}_${s.fecha_hora.slice(0, 10)}`, s])
  )

  const idsEntrenadores = [
    ...new Set(
      [
        ...(horarios ?? []).flatMap((h: any) => [
          h.equipos?.entrenador_principal_id,
          h.equipos?.entrenador_secundario_id,
          h.entrenador_habitual_id,
        ]),
        ...(sesionesMaterializadas ?? []).map((s: any) => s.entrenador_real_id),
        ...puntuales.flatMap((p: any) => [p.equipo_entrenador_principal_id, p.equipo_entrenador_secundario_id, p.entrenador_real_id]),
      ].filter(Boolean)
    ),
  ]
  const { data: nombresEntrenadores } =
    idsEntrenadores.length > 0
      ? await supabase.rpc('nombres_usuarios', { p_ids: idsEntrenadores })
      : { data: [] as { id: string; nombre: string }[] }
  const nombrePorEntrenadorId = new Map((nombresEntrenadores ?? []).map((p: any) => [p.id, p.nombre]))

  const puntualesPorFecha = new Map<string, any[]>()
  for (const s of puntuales) {
    const fecha = s.fecha_hora.slice(0, 10)
    if (!puntualesPorFecha.has(fecha)) puntualesPorFecha.set(fecha, [])
    const cancelada = s.estado === 'cancelada'
    const equipoParaRol = {
      entrenador_principal_id: s.equipo_entrenador_principal_id ?? null,
      entrenador_secundario_id: s.equipo_entrenador_secundario_id ?? null,
    }
    const entrenadorId = s.entrenador_real_id ?? null
    const inicio = new Date(s.fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
    const duracionMin = s.duracion_minutos ?? 90
    const fin = minutosAHora(aMinutos(inicio) + duracionMin)
    puntualesPorFecha.get(fecha)!.push({
      id: s.id,
      hora: `${inicio}–${fin}`,
      inicioMinutos: aMinutos(inicio),
      finMinutos: aMinutos(inicio) + duracionMin,
      tipo: 'puntual' as const,
      cancelada,
      motivoCancelacion: s.motivo_cancelacion,
      equipo: { nombre: s.equipo_nombre, tipo_liga: s.equipo_tipo_liga, categoria: s.equipo_categoria, ...equipoParaRol },
      entrenadorId,
      entrenadorNombre: nombrePorEntrenadorId.get(entrenadorId) ?? null,
      entrenadorRol: rolEntrenadorEquipo(entrenadorId, equipoParaRol),
      cancha: { id: s.cancha_id, nombre: s.cancha_nombre, pabellones: { id: s.pabellon_id, nombre: s.pabellon_nombre } },
    })
  }

  function entradasDelDia(fecha: string) {
    const diaSemanaNum = new Date(`${fecha}T12:00:00`).getDay()

    const recurrentesDelDia = (horarios ?? [])
      .filter((h: any) => h.dia_semana === diaSemanaNum)
      .filter((h: any) => h.vigente_desde <= fecha && (!h.vigente_hasta || h.vigente_hasta >= fecha))
      // Issue #261: un par fusionado se presenta como una única entrada.
      .filter((h: any) => !h.fusionado_con_id || h.id < h.fusionado_con_id)
      .map((h: any) => {
        const inicio = h.hora_inicio.slice(0, 5)
        const duracionMin = h.duracion_minutos ?? 90
        const fin = minutosAHora(aMinutos(inicio) + duracionMin)
        const clave = `${h.id}_${fecha}`
        const sesionMaterializada = sesionesPorOcurrencia.get(clave)
        const cancelada = sesionMaterializada
          ? sesionMaterializada.estado === 'cancelada'
          : motivoOcurrenciaPorClave.has(clave)
        const motivoCancelacion = sesionMaterializada
          ? sesionMaterializada.motivo_cancelacion
          : motivoOcurrenciaPorClave.get(clave)
        const equipoParaRol = {
          entrenador_principal_id: h.equipos?.entrenador_principal_id ?? null,
          entrenador_secundario_id: h.equipos?.entrenador_secundario_id ?? null,
        }
        const entrenadorId = sesionMaterializada
          ? sesionMaterializada.entrenador_real_id ?? null
          : h.entrenador_habitual_id ?? null
        const parejaHorario = h.fusionado_con_id
          ? (horarios ?? []).find((otro: any) => otro.id === h.fusionado_con_id)
          : null
        const canchaNombre = parejaHorario
          ? `${h.canchas?.nombre ?? ''} + ${parejaHorario.canchas?.nombre ?? ''}`
          : h.canchas?.nombre ?? null

        return {
          id: h.id,
          hora: `${inicio}–${fin}`,
          inicioMinutos: aMinutos(inicio),
          finMinutos: aMinutos(inicio) + duracionMin,
          tipo: 'recurrente' as const,
          equipo: h.equipos,
          entrenadorId,
          entrenadorNombre: nombrePorEntrenadorId.get(entrenadorId) ?? null,
          entrenadorRol: rolEntrenadorEquipo(entrenadorId, equipoParaRol),
          cancha: h.canchas,
          canchaNombre,
          cancelada,
          motivoCancelacion,
        }
      })

    return [...recurrentesDelDia, ...(puntualesPorFecha.get(fecha) ?? [])]
  }

  const dias: CuadranteDia[] = diasDeLaSemana.map((fecha) => {
    const entradas = entradasDelDia(fecha)
    const esHoy = fecha === hoy
    const diaSemanaNum = new Date(`${fecha}T12:00:00`).getDay()

    return {
      fecha,
      esHoy,
      esFinDeSemana: diaSemanaNum === 0 || diaSemanaNum === 6,
      etiqueta: (
        <div className="flex items-center gap-2">
          <span className={`text-sm font-medium font-body ${esHoy ? 'text-club' : 'text-ink'}`}>
            {NOMBRES_DIA_CORTO[diaSemanaNum]}{' '}
            {new Date(`${fecha}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
          </span>
          {esHoy && <StatusBadge label="Hoy" tono="exito" />}
        </div>
      ),
      eventos: entradas.map((e: any) => {
        const colorLiga = coloresTipoLiga(e.equipo?.tipo_liga ?? null)
        return {
          id: `${e.tipo}-${e.id}`,
          inicioMinutos: e.inicioMinutos,
          finMinutos: e.finMinutos,
          contenido: (
            <TrainingCard
              horaInicio={e.hora.split('–')[0]}
              horaRango={e.hora}
              equipoNombre={e.equipo?.nombre ?? '—'}
              pabellonNombre={e.cancha?.pabellones?.nombre ?? null}
              canchaNombre={e.canchaNombre ?? e.cancha?.nombre ?? null}
              colorFondo={colorLiga.fondo}
              colorBorde={colorLiga.borde}
              entrenadorEtiqueta={
                e.entrenadorRol + (e.entrenadorRol !== 'Sin asignar' ? `: ${e.entrenadorNombre ?? '—'}` : '')
              }
              entrenadorVisible
              esPuntual={e.tipo === 'puntual'}
              cancelada={e.cancelada}
              motivoCancelacion={e.cancelada ? etiquetaMotivoCancelacion(e.motivoCancelacion) : null}
            />
          ),
        }
      }),
    }
  })

  return { dias, error: errorHorarios || errorPuntuales ? (errorHorarios?.message || errorPuntuales?.message || null) : null }
}

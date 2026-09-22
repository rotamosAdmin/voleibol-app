import { redirect } from 'next/navigation'
import { Lock } from 'lucide-react'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { fechaHoyEnZonaClub, construirFechaHora } from '@/lib/zonaHoraria'
import { coloresTipoLiga } from '@/lib/clasificacionEquipos'
import { etiquetaMotivoCancelacion } from '@/lib/motivosCancelacion'
import { rolEntrenadorEquipo } from '@/lib/rolEntrenador'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'
import { ETIQUETA_ESTADO_PARTIDO, TONO_ESTADO_PARTIDO } from '@/lib/estadosPartido'
import { DURACION_PARTIDO_MINUTOS_POR_DEFECTO } from '@/lib/duracionPartido'
import PageHeader from '@/components/ui/PageHeader'
import StatusBadge from '@/components/ui/StatusBadge'
import WeekGrid from '@/components/ui/WeekGrid'
import TrainingCard from '@/components/ui/TrainingCard'
import SelectorSemanaCuadrante from '@/components/cuadrante/SelectorSemanaCuadrante'
import FiltrosCuadrante from '@/components/cuadrante/FiltrosCuadrante'
import LeyendaTiposLiga from '@/components/cuadrante/LeyendaTiposLiga'
import BotonCancelarCuadrante from './BotonCancelarCuadrante'
import BotonDeshacerCuadrante from './BotonDeshacerCuadrante'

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

function sumarDias(fechaISO: string, n: number): string {
  const d = new Date(`${fechaISO}T12:00:00`)
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

function lunesDeLaSemana(fechaISO: string): string {
  const d = new Date(`${fechaISO}T12:00:00`)
  const diasDesdeElLunes = (d.getDay() + 6) % 7
  return sumarDias(fechaISO, -diasDesdeElLunes)
}

export default async function PaginaCuadranteEntrenador({
  searchParams,
}: {
  searchParams: Promise<{ inicio?: string; pabellon?: string; cancha?: string; entrenador?: string; partidos?: string }>
}) {
  const sp = await searchParams
  // supabase (SDK) se conserva solo para las RPC de más abajo
  // (cuadrante_entrenamientos_puntuales, nombres_usuarios,
  // sesion_sigue_en_conflicto, comprobar_conflicto_horario) — fuera de
  // alcance de la 120.2, que solo migra la resolución de identidad.
  const supabase = await crearClienteSupabaseServidor()
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const inicioSemana = sp.inicio || lunesDeLaSemana(hoy)
  const finSemana = sumarDias(inicioSemana, 6)
  const diasDeLaSemana = Array.from({ length: 7 }, (_, i) => sumarDias(inicioSemana, i))
  const pabellonFiltro = sp.pabellon || ''
  const canchaFiltro = sp.cancha || ''
  const entrenadorFiltro = sp.entrenador || ''
  // Los entrenamientos no se planifican en fin de semana — se ocultan por
  // defecto y solo se muestran (vacíos, hoy) si el usuario marca "Mostrar
  // partidos", pensado para cuando los partidos (fuera de alcance del
  // #203) empiecen a aparecer también aquí (issue #203, comprobación
  // manual).
  const mostrarPartidos = sp.partidos === '1'

  const sufijoFiltros =
    (pabellonFiltro ? `&pabellon=${pabellonFiltro}` : '') +
    (canchaFiltro ? `&cancha=${canchaFiltro}` : '') +
    (entrenadorFiltro ? `&entrenador=${entrenadorFiltro}` : '') +
    (mostrarPartidos ? '&partidos=1' : '')

  const { data: puntuales, error: errorPuntuales } = await supabase.rpc('cuadrante_entrenamientos_puntuales', {
    p_desde: inicioSemana,
    p_hasta: finSemana,
  })

  const { data: entrenadoresFiltro } = await supabase.rpc('entrenadores_activos')

  const { pabellonesFiltroSinOrdenar, horarios, ocurrenciasCanceladas, sesionesMaterializadas, partidos, error: errorHorarios } =
    await conTransaccion(async (client) => {
      const { rows: pabellonesRows } = await client.query<{ id: string; nombre: string }>(
        'select id, nombre from pabellones order by nombre'
      )
      const { rows: canchasSimples } = await client.query<{ id: string; nombre: string; pabellon_id: string }>(
        'select id, nombre, pabellon_id from canchas'
      )
      const pabellonesFiltroSinOrdenar = pabellonesRows.map((p) => ({
        ...p,
        canchas: canchasSimples.filter((c) => c.pabellon_id === p.id).map((c) => ({ id: c.id, nombre: c.nombre })),
      }))

      const { rows: horariosRows } = await client.query(
        `select
           h.id, h.dia_semana, h.hora_inicio, h.duracion_minutos, h.vigente_desde, h.vigente_hasta, h.entrenador_habitual_id, h.fusionado_con_id,
           eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga, eq.categoria as equipo_categoria,
           eq.entrenador_principal_id as equipo_entrenador_principal_id, eq.entrenador_secundario_id as equipo_entrenador_secundario_id,
           ca.id as cancha_id, ca.nombre as cancha_nombre, pa.id as pabellon_id, pa.nombre as pabellon_nombre
         from horarios_planificados h
         join equipos eq on eq.id = h.equipo_id
         left join canchas ca on ca.id = h.cancha_id
         left join pabellones pa on pa.id = ca.pabellon_id`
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

      // Replica las 2 policies de SELECT de "sesiones" (ver
      // app/entrenador/sesion/[id]/page.tsx): un entrenador cualquiera solo
      // ve, de las sesiones ya materializadas, las suyas (asignado/real) o
      // las de un equipo donde es segundo — el resto de horarios se siguen
      // mostrando (vienen de horarios_planificados, sin esa restricción),
      // solo que sin saber si están cancelados o quién los lleva de hecho
      // (mismo comportamiento exacto que con RLS antes de esta migración,
      // no se amplía como efecto colateral).
      const { rows: sesionesMaterializadas } = horarioIds.length > 0
        ? await client.query(
            `select s.id, s.estado, e.motivo_cancelacion, e.horario_planificado_id, e.fecha_hora, s.entrenador_real_id, e.duracion_minutos
             from sesiones s
             join eventos e on e.id = s.evento_id
             where e.horario_planificado_id = any($1::uuid[])
               and e.fecha_hora >= $2 and e.fecha_hora < $3
               and (
                 s.entrenador_asignado_id = $4 or s.entrenador_real_id = $4 or es_admin()
                 or exists (select 1 from equipos where id = e.equipo_id and entrenador_secundario_id = $4)
               )`,
            [horarioIds, construirFechaHora(inicioSemana, '00:00'), construirFechaHora(sumarDias(finSemana, 1), '00:00'), usuarioId]
          )
        : { rows: [] as any[] }

      // Issue #348: partidos propios de la semana — mismo filtro que la
      // policy real de SELECT de "partidos" (entrenador_id =
      // app_current_user_id() o admin), replicada a mano porque
      // conTransaccion no hereda RLS (techdebt #171).
      const { rows: esAdminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      const esAdmin = esAdminRows[0]?.es_admin ?? false
      const { rows: partidosRows } = await client.query(
        `select
           pa.id, pa.rival, pa.es_local, pa.lugar, pa.jornada, pa.competicion, pa.estado, pa.entrenador_id,
           e.fecha_hora, e.duracion_minutos,
           eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga, eq.categoria as equipo_categoria,
           ca.id as cancha_id, ca.nombre as cancha_nombre, pab.id as pabellon_id, pab.nombre as pabellon_nombre
         from partidos pa
         join eventos e on e.id = pa.evento_id
         join equipos eq on eq.id = e.equipo_id
         left join canchas ca on ca.id = e.cancha_id
         left join pabellones pab on pab.id = ca.pabellon_id
         where e.fecha_hora >= $1 and e.fecha_hora < $2
           and (pa.entrenador_id = $3 or $4)`,
        [construirFechaHora(inicioSemana, '00:00'), construirFechaHora(sumarDias(finSemana, 1), '00:00'), usuarioId, esAdmin]
      )
      const partidos = partidosRows.map((p: any) => ({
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
        canchas: { id: p.cancha_id, nombre: p.cancha_nombre, pabellones: { id: p.pabellon_id, nombre: p.pabellon_nombre } },
      }))

      return { pabellonesFiltroSinOrdenar, horarios, ocurrenciasCanceladas, sesionesMaterializadas, partidos, error: null as { message: string } | null }
    }, usuarioId)

  const pabellonesFiltro = ordenarPabellonesConCanchas(pabellonesFiltroSinOrdenar)

  const motivoOcurrenciaPorClave = new Map(
    (ocurrenciasCanceladas ?? []).map((o: any) => [`${o.horario_planificado_id}_${o.fecha}`, o.motivo])
  )
  const sesionesPorOcurrencia = new Map(
    (sesionesMaterializadas ?? []).map((s: any) => [`${s.horario_planificado_id}_${s.fecha_hora.slice(0, 10)}`, s])
  )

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
    ...new Set(
      [
        ...(horarios ?? []).flatMap((h: any) => [
          h.equipos?.entrenador_principal_id,
          h.equipos?.entrenador_secundario_id,
          h.entrenador_habitual_id,
        ]),
        ...(sesionesMaterializadas ?? []).map((s: any) => s.entrenador_real_id),
        ...(puntuales ?? []).flatMap((p: any) => [
          p.equipo_entrenador_principal_id,
          p.equipo_entrenador_secundario_id,
          p.entrenador_real_id,
        ]),
        ...(partidos ?? []).map((p: any) => p.entrenador_id),
      ].filter(Boolean)
    ),
  ]
  const { data: nombresEntrenadores } =
    idsEntrenadores.length > 0
      ? await supabase.rpc('nombres_usuarios', { p_ids: idsEntrenadores })
      : { data: [] as { id: string; nombre: string }[] }
  const nombrePorEntrenadorId = new Map((nombresEntrenadores ?? []).map((p: any) => [p.id, p.nombre]))

  // "Deshacer" solo se ofrece mientras nadie más haya ocupado el hueco —
  // mismo criterio que en la lista de hoy y en la pantalla de sesión (ver
  // issue #4). Se calcula aquí, de una vez, para no lanzar una consulta por
  // fila al renderizar.
  const idsCanceladosMaterializados = [
    ...(sesionesMaterializadas ?? []).filter((s: any) => s.estado === 'cancelada').map((s: any) => s.id),
    ...(puntuales ?? []).filter((p: any) => p.estado === 'cancelada').map((p: any) => p.id),
  ]
  const huecoLibrePorSesion = new Map<string, boolean>()
  await Promise.all(
    idsCanceladosMaterializados.map(async (id: string) => {
      const { data: sigueEnConflicto } = await supabase.rpc('sesion_sigue_en_conflicto', { p_sesion_id: id })
      huecoLibrePorSesion.set(id, !sigueEnConflicto)
    })
  )

  const huecoLibrePorOcurrencia = new Map<string, boolean>()
  await Promise.all(
    (ocurrenciasCanceladas ?? []).map(async (o: any) => {
      const horario = (horarios ?? []).find((h: any) => h.id === o.horario_planificado_id)
      if (!horario) return
      const fechaHoraISO = construirFechaHora(o.fecha, horario.hora_inicio.slice(0, 5))
      const { data: conflictos } = await supabase.rpc('comprobar_conflicto_horario', {
        p_cancha_id: (horario.canchas as any)?.id,
        p_fecha_hora: fechaHoraISO,
        p_duracion_minutos: horario.duracion_minutos ?? 90,
      })
      huecoLibrePorOcurrencia.set(`${o.horario_planificado_id}_${o.fecha}`, !(conflictos && conflictos.length > 0))
    })
  )

  const error = errorHorarios || errorPuntuales

  const puntualesPorFecha = new Map<string, any[]>()
  for (const s of puntuales ?? []) {
    const fecha = (s as any).fecha_hora.slice(0, 10)
    if (!puntualesPorFecha.has(fecha)) puntualesPorFecha.set(fecha, [])
    const cancelada = (s as any).estado === 'cancelada'
    const equipoParaRol = {
      entrenador_principal_id: (s as any).equipo_entrenador_principal_id ?? null,
      entrenador_secundario_id: (s as any).equipo_entrenador_secundario_id ?? null,
    }
    const entrenadorId = (s as any).entrenador_real_id ?? null
    const inicio = new Date((s as any).fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
    const duracionMin = (s as any).duracion_minutos ?? 90
    const fin = minutosAHora(aMinutos(inicio) + duracionMin)
    puntualesPorFecha.get(fecha)!.push({
      id: s.id,
      sesionId: s.id,
      estadoSesion: (s as any).estado,
      hora: `${inicio}–${fin}`,
      inicioMinutos: aMinutos(inicio),
      finMinutos: aMinutos(inicio) + duracionMin,
      duracionMin,
      duracionMinutosEmail: duracionMin,
      fechaHoraISO: (s as any).fecha_hora,
      tipo: 'puntual' as const,
      cancelada,
      motivoCancelacion: (s as any).motivo_cancelacion,
      huecoLibre: cancelada ? huecoLibrePorSesion.get(s.id) : undefined,
      equipo: {
        nombre: (s as any).equipo_nombre,
        tipo_liga: (s as any).equipo_tipo_liga,
        categoria: (s as any).equipo_categoria,
        ...equipoParaRol,
      },
      entrenadorId,
      entrenadorNombre: nombrePorEntrenadorId.get(entrenadorId) ?? null,
      entrenadorRol: rolEntrenadorEquipo(entrenadorId, equipoParaRol),
      cancha: { id: (s as any).cancha_id, nombre: (s as any).cancha_nombre, pabellones: { id: (s as any).pabellon_id, nombre: (s as any).pabellon_nombre } },
    })
  }

  // Partidos agrupados por fecha (YYYY-MM-DD) — issue #348. La duración es
  // siempre una estimación (ver lib/duracionPartido.ts): un partido no
  // guarda `eventos.duracion_minutos`.
  const partidosPorFecha = new Map<string, any[]>()
  for (const p of partidos ?? []) {
    const fecha = (p as any).fecha_hora.slice(0, 10)
    if (!partidosPorFecha.has(fecha)) partidosPorFecha.set(fecha, [])
    const entrenadorId = (p as any).entrenador_id ?? null
    const inicio = new Date((p as any).fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
    const duracionMin = (p as any).duracion_minutos ?? DURACION_PARTIDO_MINUTOS_POR_DEFECTO
    const fin = minutosAHora(aMinutos(inicio) + duracionMin)
    partidosPorFecha.get(fecha)!.push({
      id: p.id,
      hora: `${inicio}–${fin}`,
      inicioMinutos: aMinutos(inicio),
      finMinutos: aMinutos(inicio) + duracionMin,
      duracionMin,
      tipo: 'partido' as const,
      equipo: (p as any).equipos,
      rival: (p as any).rival,
      esLocal: (p as any).es_local,
      lugar: (p as any).lugar,
      estado: (p as any).estado,
      entrenadorId,
      entrenadorNombre: nombrePorEntrenadorId.get(entrenadorId) ?? null,
      cancha: (p as any).canchas,
    })
  }

  function entradasDelDia(fecha: string) {
    const diaSemanaNum = new Date(`${fecha}T12:00:00`).getDay()

    const recurrentesDelDia = (horarios ?? [])
      .filter((h: any) => h.dia_semana === diaSemanaNum)
      .filter((h: any) => h.vigente_desde <= fecha && (!h.vigente_hasta || h.vigente_hasta >= fecha))
      // Issue #261: un par fusionado (issue #259) se presenta como una
      // única entrada — el horario con el id "menor" hace de principal, la
      // pareja solo aporta su cancha y el objetivo de cancelación/deshacer.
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
        const huecoLibre = !cancelada
          ? undefined
          : sesionMaterializada
          ? huecoLibrePorSesion.get(sesionMaterializada.id)
          : huecoLibrePorOcurrencia.get(clave)
        // El entrenador a mostrar es el de la sesión ya materializada
        // (entrenador_real_id, "quien la lleva de hecho") si existe, o si
        // no el entrenador habitual vigente del horario — nunca el
        // principal del equipo a secas (issue #71).
        const equipoParaRol = {
          entrenador_principal_id: h.equipos?.entrenador_principal_id ?? null,
          entrenador_secundario_id: h.equipos?.entrenador_secundario_id ?? null,
        }
        const entrenadorId = sesionMaterializada
          ? sesionMaterializada.entrenador_real_id ?? null
          : h.entrenador_habitual_id ?? null
        // Para el email de hueco liberado/ocupado (issue #99), la duración
        // debe reflejar eventos.duracion_minutos cuando ya hay sesión
        // materializada (puede diferir de la del horario si esta se editó
        // después — patrón de snapshot ya usado en el resto de la app), y
        // horarios_planificados.duracion_minutos si aún no la hay.
        const duracionMinutosEmail = sesionMaterializada
          ? sesionMaterializada.duracion_minutos ?? duracionMin
          : duracionMin
        const parejaHorario = h.fusionado_con_id
          ? (horarios ?? []).find((otro: any) => otro.id === h.fusionado_con_id)
          : null
        const canchaNombre = parejaHorario
          ? `${h.canchas?.nombre ?? ''} + ${parejaHorario.canchas?.nombre ?? ''}`
          : h.canchas?.nombre ?? null
        // Issue #261: el objetivo de cancelar/deshacer de la pareja, para
        // que las acciones actúen sobre las dos pistas del entrenamiento
        // fusionado a la vez (misma sesión, por debajo dos filas reales).
        let objetivoPareja: { modo: 'sesion'; sesionId: string } | { modo: 'ocurrencia'; horarioId: string; fecha: string } | null = null
        if (parejaHorario) {
          const clavePareja = `${parejaHorario.id}_${fecha}`
          const sesionParejaMaterializada = sesionesPorOcurrencia.get(clavePareja)
          objetivoPareja = sesionParejaMaterializada
            ? { modo: 'sesion', sesionId: sesionParejaMaterializada.id }
            : { modo: 'ocurrencia', horarioId: parejaHorario.id, fecha }
        }
        return {
          id: h.id,
          hora: `${inicio}–${fin}`,
          inicioMinutos: aMinutos(inicio),
          finMinutos: aMinutos(inicio) + duracionMin,
          duracionMin,
          duracionMinutosEmail,
          fechaHoraISO: construirFechaHora(fecha, inicio),
          tipo: 'recurrente' as const,
          equipo: h.equipos,
          entrenadorId,
          entrenadorNombre: nombrePorEntrenadorId.get(entrenadorId) ?? null,
          entrenadorRol: rolEntrenadorEquipo(entrenadorId, equipoParaRol),
          cancha: h.canchas,
          canchaNombre,
          cancelada,
          motivoCancelacion,
          huecoLibre,
          sesionId: sesionMaterializada?.id ?? null,
          estadoSesion: sesionMaterializada?.estado ?? null,
          horarioId: h.id,
          fecha,
          objetivoPareja,
        }
      })

    const todas = [
      ...recurrentesDelDia,
      ...(puntualesPorFecha.get(fecha) ?? []),
      ...(mostrarPartidos ? partidosPorFecha.get(fecha) ?? [] : []),
    ]

    return todas.filter((e: any) => {
      if (pabellonFiltro && e.cancha?.pabellones?.id !== pabellonFiltro) return false
      if (canchaFiltro && e.cancha?.id !== canchaFiltro) return false
      if (entrenadorFiltro && e.entrenadorId !== entrenadorFiltro) return false
      return true
    })
  }

  const hrefSemana = (inicio: string) => `/entrenador/cuadrante?inicio=${inicio}${sufijoFiltros}`
  const rangoTexto =
    `${new Date(`${inicioSemana}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}` +
    ` – ${new Date(`${finSemana}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`

  const dias = diasDeLaSemana.map((fecha) => {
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
      eventos: entradas.map((e) => {
        const esPartido = e.tipo === 'partido'
        const puedeActuar =
          !esPartido &&
          (usuarioId === e.equipo?.entrenador_principal_id ||
            usuarioId === e.equipo?.entrenador_secundario_id ||
            usuarioId === e.entrenadorId)
        const contexto = {
          equipoNombre: e.equipo?.nombre ?? '—',
          pabellonNombre: e.cancha?.pabellones?.nombre ?? null,
          canchaNombre: e.cancha?.nombre ?? null,
          fechaHora: e.fechaHoraISO,
          duracionMinutos: e.duracionMinutosEmail ?? null,
        }
        const objetivo =
          e.tipo === 'puntual' || e.sesionId
            ? ({ modo: 'sesion' as const, sesionId: e.sesionId })
            : ({ modo: 'ocurrencia' as const, horarioId: e.horarioId, fecha: e.fecha })
        const colorLiga = coloresTipoLiga(e.equipo?.tipo_liga ?? null)

        return {
          id: `${e.tipo}-${e.id}`,
          inicioMinutos: e.inicioMinutos,
          finMinutos: e.finMinutos,
          contenido: (
            <TrainingCard
              horaInicio={e.hora.split('–')[0]}
              horaRango={e.hora}
              equipoNombre={esPartido ? `${e.equipo?.nombre ?? '—'} vs ${e.rival}` : e.equipo?.nombre ?? '—'}
              pabellonNombre={esPartido ? (e.esLocal ? e.cancha?.pabellones?.nombre ?? null : e.lugar) : e.cancha?.pabellones?.nombre ?? null}
              canchaNombre={esPartido ? (e.esLocal ? e.cancha?.nombre ?? null : null) : e.canchaNombre ?? e.cancha?.nombre ?? null}
              colorFondo={colorLiga.fondo}
              colorBorde={colorLiga.borde}
              entrenadorEtiqueta={
                esPartido
                  ? e.entrenadorId
                    ? `Entrenador: ${e.entrenadorNombre ?? '—'}`
                    : 'Sin asignar'
                  : e.entrenadorRol + (e.entrenadorRol !== 'Sin asignar' ? `: ${e.entrenadorNombre ?? '—'}` : '')
              }
              esPuntual={e.tipo === 'puntual'}
              cancelada={esPartido ? e.estado === 'cancelado' : e.cancelada}
              motivoCancelacion={!esPartido && e.cancelada ? etiquetaMotivoCancelacion(e.motivoCancelacion) : null}
              estadoBadge={
                esPartido ? (
                  <StatusBadge label={ETIQUETA_ESTADO_PARTIDO[e.estado] ?? e.estado} tono={TONO_ESTADO_PARTIDO[e.estado] ?? 'neutral'} />
                ) : undefined
              }
              acciones={
                puedeActuar ? (
                  e.cancelada ? (
                    e.huecoLibre ? (
                      <BotonDeshacerCuadrante objetivo={objetivo} objetivoPareja={e.objetivoPareja ?? null} contexto={contexto} />
                    ) : (
                      <span title="Hueco ocupado" aria-label="Hueco ocupado" className="shrink-0 text-text-secondary">
                        <Lock size={14} aria-hidden="true" />
                      </span>
                    )
                  ) : (
                    e.estadoSesion !== 'finalizada' && (
                      <BotonCancelarCuadrante objetivo={objetivo} objetivoPareja={e.objetivoPareja ?? null} contexto={contexto} />
                    )
                  )
                ) : undefined
              }
            />
          ),
        }
      }),
    }
  })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader titulo="Cuadrante" subtitulo="Entrenamientos de tus equipos, semana a semana" />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <SelectorSemanaCuadrante
          rangoTexto={rangoTexto}
          hrefAnterior={hrefSemana(sumarDias(inicioSemana, -7))}
          hrefSiguiente={hrefSemana(sumarDias(inicioSemana, 7))}
          hrefHoy={`/entrenador/cuadrante${sufijoFiltros ? '?' + sufijoFiltros.slice(1) : ''}`}
        />

        <FiltrosCuadrante
          basePath="/entrenador/cuadrante"
          inicioSemana={inicioSemana}
          pabellones={pabellonesFiltro ?? []}
          entrenadores={entrenadoresFiltro ?? []}
          pabellonFiltro={pabellonFiltro}
          canchaFiltro={canchaFiltro}
          entrenadorFiltro={entrenadorFiltro}
          mostrarPartidos={mostrarPartidos}
        />
      </div>

      {error && <p className="text-sm font-body text-danger">No se ha podido cargar el cuadrante: {error.message}</p>}

      <LeyendaTiposLiga />

      <WeekGrid
        dias={mostrarPartidos ? dias : dias.filter((d) => !d.esFinDeSemana)}
        mensajeVacio={mostrarPartidos ? 'Sin entrenamientos ni partidos.' : undefined}
      />
    </div>
  )
}

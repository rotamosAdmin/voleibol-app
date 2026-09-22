import Link from 'next/link'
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
import BotonBorrarPuntual from './BotonBorrarPuntual'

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
  const diasDesdeElLunes = (d.getDay() + 6) % 7 // getDay(): 0=domingo
  return sumarDias(fechaISO, -diasDesdeElLunes)
}

export default async function PaginaCuadrante({
  searchParams,
}: {
  searchParams: Promise<{ inicio?: string; pabellon?: string; cancha?: string; entrenador?: string; partidos?: string }>
}) {
  const sp = await searchParams
  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const inicioSemana = sp.inicio || lunesDeLaSemana(hoy)
  const finSemana = sumarDias(inicioSemana, 6)
  const pabellonFiltro = sp.pabellon || ''
  const canchaFiltro = sp.cancha || ''
  const entrenadorFiltro = sp.entrenador || ''
  // Los entrenamientos recurrentes no se planifican en fin de semana, así
  // que un sábado/domingo sin ningún entrenamiento puntual tampoco se
  // muestra por defecto — solo aparece si el usuario marca "Mostrar
  // partidos" (pensado para cuando los partidos, fuera de alcance del
  // #203, empiecen a aparecer también aquí) o si ese día sí tiene algo real
  // que mostrar (un entrenamiento puntual sí se puede crear en fin de
  // semana y debe verse siempre, se marque o no "Mostrar partidos").
  const mostrarPartidos = sp.partidos === '1'

  const diasDeLaSemana = Array.from({ length: 7 }, (_, i) => sumarDias(inicioSemana, i))

  const sufijoFiltros =
    (pabellonFiltro ? `&pabellon=${pabellonFiltro}` : '') +
    (canchaFiltro ? `&cancha=${canchaFiltro}` : '') +
    (entrenadorFiltro ? `&entrenador=${entrenadorFiltro}` : '') +
    (mostrarPartidos ? '&partidos=1' : '')

  // supabase (SDK) se conserva solo para las RPC nombres_usuarios /
  // entrenadores_activos de más abajo — fuera de alcance de la 120.2, que
  // solo migra la resolución de identidad.
  const supabase = await crearClienteSupabaseServidor()
  const usuarioId = await obtenerUsuarioActual()
  const { data: entrenadoresFiltro } = usuarioId
    ? await supabase.rpc('entrenadores_activos')
    : { data: [] as { id: string; nombre: string }[] }

  const datos = usuarioId
    ? await conTransaccion(async (client) => {
        const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
        if (!adminRows[0]?.es_admin) {
          return { pabellonesFiltroSinOrdenar: [] as any[], horarios: [] as any[], puntuales: [] as any[], partidos: [] as any[], ocurrenciasCanceladas: [] as any[], sesionesMaterializadas: [] as any[], error: { message: 'Solo un administrador puede ver esto' } }
        }

        const { rows: pabellonesRows } = await client.query('select id, nombre from pabellones order by nombre')
        const { rows: canchasSimples } = await client.query('select id, nombre, pabellon_id from canchas')
        const pabellonesFiltroSinOrdenar = pabellonesRows.map((p: any) => ({
          ...p,
          canchas: canchasSimples.filter((c: any) => c.pabellon_id === p.id).map((c: any) => ({ id: c.id, nombre: c.nombre })),
        }))

        const { rows: horariosRows } = await client.query(
          `select
             h.id, h.dia_semana, h.hora_inicio, h.duracion_minutos, h.vigente_desde, h.vigente_hasta, h.entrenador_habitual_id, h.fusionado_con_id,
             eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga, eq.categoria as equipo_categoria, eq.temporada_id as equipo_temporada_id,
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
            id: h.equipo_id, nombre: h.equipo_nombre, tipo_liga: h.equipo_tipo_liga, categoria: h.equipo_categoria, temporada_id: h.equipo_temporada_id,
            entrenador_principal_id: h.equipo_entrenador_principal_id, entrenador_secundario_id: h.equipo_entrenador_secundario_id,
          },
          canchas: { id: h.cancha_id, nombre: h.cancha_nombre, pabellones: { id: h.pabellon_id, nombre: h.pabellon_nombre } },
        }))

        const { rows: puntualesRows } = await client.query(
          `select
             s.id, e.fecha_hora, e.duracion_minutos, s.balones_perdidos, s.estado, e.motivo_cancelacion, s.entrenador_real_id,
             eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga, eq.categoria as equipo_categoria, eq.temporada_id as equipo_temporada_id,
             eq.entrenador_principal_id as equipo_entrenador_principal_id, eq.entrenador_secundario_id as equipo_entrenador_secundario_id,
             ca.id as cancha_id, ca.nombre as cancha_nombre, pa.id as pabellon_id, pa.nombre as pabellon_nombre
           from sesiones s
           join eventos e on e.id = s.evento_id
           join equipos eq on eq.id = e.equipo_id
           left join canchas ca on ca.id = e.cancha_id
           left join pabellones pa on pa.id = ca.pabellon_id
           where e.horario_planificado_id is null
             and e.fecha_hora >= $1 and e.fecha_hora < $2`,
          [construirFechaHora(inicioSemana, '00:00'), construirFechaHora(sumarDias(finSemana, 1), '00:00')]
        )
        const idsPuntuales = puntualesRows.map((s: any) => s.id)
        const { rows: incidenciasPuntuales } = idsPuntuales.length > 0
          ? await client.query('select sesion_id, id, estado from incidencias where sesion_id = any($1::uuid[])', [idsPuntuales])
          : { rows: [] as any[] }
        const puntuales = puntualesRows.map((s: any) => ({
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
          incidencias: incidenciasPuntuales.filter((i: any) => i.sesion_id === s.id).map((i: any) => ({ id: i.id, estado: i.estado })),
        }))

        // Issue #348: partidos de la semana, mismo rango que "puntuales" —
        // se filtran por mostrarPartidos más abajo, al construir
        // entradasDelDia, no aquí (mismo criterio que el resto de filtros
        // de esta página, todos post-consulta).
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
           where e.fecha_hora >= $1 and e.fecha_hora < $2`,
          [construirFechaHora(inicioSemana, '00:00'), construirFechaHora(sumarDias(finSemana, 1), '00:00')]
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
            id: p.equipo_id, nombre: p.equipo_nombre, tipo_liga: p.equipo_tipo_liga, categoria: p.equipo_categoria,
          },
          canchas: { id: p.cancha_id, nombre: p.cancha_nombre, pabellones: { id: p.pabellon_id, nombre: p.pabellon_nombre } },
        }))

        const horarioIds = horarios.map((h) => h.id)
        const { rows: ocurrenciasCanceladas } = horarioIds.length > 0
          ? await client.query(
              'select horario_planificado_id, fecha, motivo from horarios_ocurrencias_canceladas where horario_planificado_id = any($1::uuid[]) and fecha >= $2 and fecha <= $3',
              [horarioIds, inicioSemana, finSemana]
            )
          : { rows: [] as any[] }
        const { rows: sesionesMaterializadas } = horarioIds.length > 0
          ? await client.query(
              `select s.id, s.estado, e.motivo_cancelacion, e.horario_planificado_id, e.fecha_hora, s.entrenador_real_id
               from sesiones s
               join eventos e on e.id = s.evento_id
               where e.horario_planificado_id = any($1::uuid[]) and e.fecha_hora >= $2 and e.fecha_hora < $3`,
              [horarioIds, construirFechaHora(inicioSemana, '00:00'), construirFechaHora(sumarDias(finSemana, 1), '00:00')]
            )
          : { rows: [] as any[] }

        return { pabellonesFiltroSinOrdenar, horarios, puntuales, partidos, ocurrenciasCanceladas, sesionesMaterializadas, error: null as { message: string } | null }
      }, usuarioId)
    : { pabellonesFiltroSinOrdenar: [] as any[], horarios: [] as any[], puntuales: [] as any[], partidos: [] as any[], ocurrenciasCanceladas: [] as any[], sesionesMaterializadas: [] as any[], error: null as { message: string } | null }

  const { pabellonesFiltroSinOrdenar, horarios, puntuales, partidos, ocurrenciasCanceladas, sesionesMaterializadas } = datos
  const pabellonesFiltro = ordenarPabellonesConCanchas(pabellonesFiltroSinOrdenar)
  const errorHorarios = datos.error
  const errorPuntuales = datos.error

  const ocurrenciasCanceladasPorClave = new Map(
    (ocurrenciasCanceladas ?? []).map((o: any) => [`${o.horario_planificado_id}_${o.fecha}`, o.motivo])
  )
  const sesionesPorOcurrencia = new Map(
    (sesionesMaterializadas ?? []).map((s: any) => [`${s.horario_planificado_id}_${s.fecha_hora.slice(0, 10)}`, s])
  )

  // El nombre de cada entrenador implicado (principal/secundario del
  // equipo, habitual del horario, o real de la sesión/puntual ya
  // materializada) se resuelve con nombres_usuarios() en vez de un join
  // embebido a "usuarios" — mismo criterio que app/entrenador/cuadrante
  // (aquí no haría falta por RLS, admin ya tiene acceso completo, pero se
  // mantiene la misma lógica de cálculo de rol en ambas pantallas, issue
  // #71: antes se mostraba siempre el entrenador principal DEL EQUIPO,
  // nunca el entrenador real del horario o de la sesión en concreto).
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
          (p as any).equipos?.entrenador_principal_id,
          (p as any).equipos?.entrenador_secundario_id,
          (p as any).entrenador_real_id,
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

  const error = errorHorarios || errorPuntuales

  // Entradas puntuales agrupadas por fecha (YYYY-MM-DD)
  const puntualesPorFecha = new Map<string, any[]>()
  for (const s of puntuales ?? []) {
    const fecha = (s as any).fecha_hora.slice(0, 10)
    if (!puntualesPorFecha.has(fecha)) puntualesPorFecha.set(fecha, [])
    const incidenciasAbiertas = ((s as any).incidencias ?? []).filter((i: any) => i.estado === 'abierta').length
    const entrenadorId = (s as any).entrenador_real_id ?? null
    const inicio = new Date((s as any).fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
    const duracionMin = (s as any).duracion_minutos ?? 90
    const fin = minutosAHora(aMinutos(inicio) + duracionMin)
    puntualesPorFecha.get(fecha)!.push({
      id: s.id,
      hora: `${inicio}–${fin}`,
      inicioMinutos: aMinutos(inicio),
      finMinutos: aMinutos(inicio) + duracionMin,
      duracionMin,
      tipo: 'puntual' as const,
      equipo: (s as any).equipos,
      entrenadorId,
      entrenadorNombre: nombrePorEntrenadorId.get(entrenadorId) ?? null,
      entrenadorRol: rolEntrenadorEquipo(entrenadorId, {
        entrenador_principal_id: (s as any).equipos?.entrenador_principal_id ?? null,
        entrenador_secundario_id: (s as any).equipos?.entrenador_secundario_id ?? null,
      }),
      cancha: (s as any).canchas,
      balonesPerdidos: (s as any).balones_perdidos ?? 0,
      incidenciasAbiertas,
      cancelada: (s as any).estado === 'cancelada',
      motivoCancelacion: (s as any).motivo_cancelacion,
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
      // pareja solo aporta el nombre de su cancha.
      .filter((h: any) => !h.fusionado_con_id || h.id < h.fusionado_con_id)
      .map((h: any) => {
        const inicio = h.hora_inicio.slice(0, 5)
        const duracionMin = h.duracion_minutos ?? 90
        const fin = minutosAHora(aMinutos(inicio) + duracionMin)
        const clave = `${h.id}_${fecha}`
        const sesionMaterializada = sesionesPorOcurrencia.get(clave)
        const cancelada = sesionMaterializada
          ? sesionMaterializada.estado === 'cancelada'
          : ocurrenciasCanceladasPorClave.has(clave)
        const motivoCancelacion = sesionMaterializada
          ? sesionMaterializada.motivo_cancelacion
          : ocurrenciasCanceladasPorClave.get(clave)
        // El entrenador a mostrar es el de la sesión ya materializada
        // (entrenador_real_id, "quien la lleva de hecho") si existe, o si
        // no el entrenador habitual vigente del horario — nunca el
        // principal del equipo a secas (issue #71).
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
          duracionMin,
          tipo: 'recurrente' as const,
          equipo: h.equipos,
          entrenadorId,
          entrenadorNombre: nombrePorEntrenadorId.get(entrenadorId) ?? null,
          entrenadorRol: rolEntrenadorEquipo(entrenadorId, {
            entrenador_principal_id: h.equipos?.entrenador_principal_id ?? null,
            entrenador_secundario_id: h.equipos?.entrenador_secundario_id ?? null,
          }),
          cancha: h.canchas,
          canchaNombre,
          cancelada,
          motivoCancelacion,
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

  const hrefSemana = (inicio: string) => `/admin/cuadrante?inicio=${inicio}${sufijoFiltros}`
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
        const colorLiga = coloresTipoLiga(e.equipo?.tipo_liga ?? null)
        const esPartido = e.tipo === 'partido'
        return {
          id: `${e.tipo}-${e.id}`,
          inicioMinutos: e.inicioMinutos,
          finMinutos: e.finMinutos,
          contenido: (
            <TrainingCard
              horaInicio={e.hora.split('–')[0]}
              horaRango={e.hora}
              equipoNombre={esPartido ? `${e.equipo?.nombre ?? '—'} vs ${e.rival}` : e.equipo?.nombre ?? '—'}
              equipoHref={!esPartido && e.equipo?.id && e.equipo?.temporada_id ? `/admin/temporadas/${e.equipo.temporada_id}/equipos/${e.equipo.id}` : undefined}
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
                e.tipo === 'puntual' ? (
                  <BotonBorrarPuntual
                    sesionId={e.id}
                    balonesPerdidos={e.balonesPerdidos ?? 0}
                    incidenciasAbiertas={e.incidenciasAbiertas ?? 0}
                  />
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
      <PageHeader titulo="Cuadrante" subtitulo="Entrenamientos de todos los equipos, semana a semana" />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <SelectorSemanaCuadrante
          rangoTexto={rangoTexto}
          hrefAnterior={hrefSemana(sumarDias(inicioSemana, -7))}
          hrefSiguiente={hrefSemana(sumarDias(inicioSemana, 7))}
          hrefHoy={`/admin/cuadrante${sufijoFiltros ? '?' + sufijoFiltros.slice(1) : ''}`}
        />

        <FiltrosCuadrante
          basePath="/admin/cuadrante"
          inicioSemana={inicioSemana}
          pabellones={pabellonesFiltro ?? []}
          entrenadores={entrenadoresFiltro ?? []}
          pabellonFiltro={pabellonFiltro}
          canchaFiltro={canchaFiltro}
          entrenadorFiltro={entrenadorFiltro}
          mostrarPartidos={mostrarPartidos}
        />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <a
          href="/api/exportar-horarios"
          className="flex h-9 w-full items-center justify-center rounded-lg border border-line bg-surface px-3 text-sm font-medium font-body text-ink hover:bg-marfil sm:w-auto sm:justify-start"
        >
          Exportar la plantilla semanal completa (CSV)
        </a>
        <Link
          href="/admin/cuadrante/importar"
          className="flex h-9 w-full items-center justify-center rounded-lg border border-line bg-surface px-3 text-sm font-medium font-body text-ink hover:bg-marfil sm:w-auto sm:justify-start"
        >
          Importar horarios planificados desde CSV
        </Link>
      </div>

      {error && <p className="text-sm font-body text-danger">No se ha podido cargar el cuadrante: {error.message}</p>}

      <LeyendaTiposLiga />

      <WeekGrid
        dias={mostrarPartidos ? dias : dias.filter((d) => !d.esFinDeSemana || d.eventos.length > 0)}
        mensajeVacio={mostrarPartidos ? 'Sin entrenamientos ni partidos.' : undefined}
      />

      <p className="text-xs font-body text-text-secondary">
        Los horarios planificados se crean y editan desde la ficha de cada equipo, dentro de su temporada, en{' '}
        <Link href="/admin/temporadas" className="underline">Temporadas</Link>.
      </p>
    </div>
  )
}

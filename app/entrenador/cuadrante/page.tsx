import { redirect } from 'next/navigation'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { fechaHoyEnZonaClub, construirFechaHora } from '@/lib/zonaHoraria'
import { TIPOS_LIGA, CATEGORIAS, etiquetaDe, claseTipoLiga } from '@/lib/clasificacionEquipos'
import { etiquetaMotivoCancelacion } from '@/lib/motivosCancelacion'
import { rolEntrenadorEquipo } from '@/lib/rolEntrenador'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'
import BotonCancelarCuadrante from './BotonCancelarCuadrante'
import BotonDeshacerCuadrante from './BotonDeshacerCuadrante'

const NOMBRES_DIA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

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
  searchParams: Promise<{ inicio?: string; pabellon?: string; cancha?: string }>
}) {
  const sp = await searchParams
  // supabase (SDK) se conserva solo para las RPC de más abajo
  // (cuadrante_entrenamientos_puntuales, nombres_perfiles,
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

  const sufijoFiltros =
    (pabellonFiltro ? `&pabellon=${pabellonFiltro}` : '') +
    (canchaFiltro ? `&cancha=${canchaFiltro}` : '')

  const { data: puntuales, error: errorPuntuales } = await supabase.rpc('cuadrante_entrenamientos_puntuales', {
    p_desde: inicioSemana,
    p_hasta: finSemana,
  })

  const { pabellonesFiltroSinOrdenar, horarios, ocurrenciasCanceladas, sesionesMaterializadas, error: errorHorarios } =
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
           h.id, h.dia_semana, h.hora_inicio, h.duracion_minutos, h.vigente_desde, h.vigente_hasta, h.entrenador_habitual_id,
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
            `select s.id, s.estado, s.motivo_cancelacion, s.horario_planificado_id, s.fecha_hora, s.entrenador_real_id, s.duracion_minutos
             from sesiones s
             where s.horario_planificado_id = any($1::uuid[])
               and s.fecha_hora >= $2 and s.fecha_hora < $3
               and (
                 s.entrenador_asignado_id = $4 or s.entrenador_real_id = $4 or es_admin()
                 or exists (select 1 from equipos where id = s.equipo_id and entrenador_secundario_id = $4)
               )`,
            [horarioIds, `${inicioSemana}T00:00:00`, `${sumarDias(finSemana, 1)}T00:00:00`, usuarioId]
          )
        : { rows: [] as any[] }

      return { pabellonesFiltroSinOrdenar, horarios, ocurrenciasCanceladas, sesionesMaterializadas, error: null as { message: string } | null }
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
  // materializada) no se puede pedir con un join embebido a "perfiles"
  // desde la sesión de un entrenador cualquiera: la policy de SELECT de
  // esa tabla solo deja ver la fila propia (o todas si es admin), así que
  // el join devolvía null — "Sin asignar" — para cualquiera que no fuera
  // precisamente esa persona. nombres_perfiles() (SECURITY DEFINER)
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
      ].filter(Boolean)
    ),
  ]
  const { data: nombresEntrenadores } =
    idsEntrenadores.length > 0
      ? await supabase.rpc('nombres_perfiles', { p_ids: idsEntrenadores })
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

  function entradasDelDia(fecha: string) {
    const diaSemanaNum = new Date(`${fecha}T12:00:00`).getDay()

    const recurrentesDelDia = (horarios ?? [])
      .filter((h: any) => h.dia_semana === diaSemanaNum)
      .filter((h: any) => h.vigente_desde <= fecha && (!h.vigente_hasta || h.vigente_hasta >= fecha))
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
        // debe reflejar sesiones.duracion_minutos cuando ya hay sesión
        // materializada (puede diferir de la del horario si esta se editó
        // después — patrón de snapshot ya usado en el resto de la app), y
        // horarios_planificados.duracion_minutos si aún no la hay.
        const duracionMinutosEmail = sesionMaterializada
          ? sesionMaterializada.duracion_minutos ?? duracionMin
          : duracionMin
        return {
          id: h.id,
          hora: `${inicio}–${fin}`,
          duracionMin,
          duracionMinutosEmail,
          fechaHoraISO: construirFechaHora(fecha, inicio),
          tipo: 'recurrente' as const,
          equipo: h.equipos,
          entrenadorId,
          entrenadorNombre: nombrePorEntrenadorId.get(entrenadorId) ?? null,
          entrenadorRol: rolEntrenadorEquipo(entrenadorId, equipoParaRol),
          cancha: h.canchas,
          cancelada,
          motivoCancelacion,
          huecoLibre,
          sesionId: sesionMaterializada?.id ?? null,
          estadoSesion: sesionMaterializada?.estado ?? null,
          horarioId: h.id,
          fecha,
        }
      })

    const todas = [...recurrentesDelDia, ...(puntualesPorFecha.get(fecha) ?? [])]

    return todas.filter((e: any) => {
      if (pabellonFiltro && e.cancha?.pabellones?.id !== pabellonFiltro) return false
      if (canchaFiltro && e.cancha?.id !== canchaFiltro) return false
      return true
    })
  }

  return (
    <div className="px-4 py-8 md:py-12">
      <div className="max-w-2xl mx-auto">
        <h1 className="font-display uppercase text-xl font-semibold tracking-wide text-[var(--tinta)] mb-1">
          Cuadrante de entrenamientos
        </h1>
        <p className="text-sm text-gray-500 mb-4">
          {new Date(`${inicioSemana}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
          {' – '}
          {new Date(`${finSemana}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
        </p>

        <div className="flex gap-2 mb-3">
          <a
            href={`/entrenador/cuadrante?inicio=${sumarDias(inicioSemana, -7)}${sufijoFiltros}`}
            className="text-sm border border-gray-300 bg-white rounded-full px-3 py-1.5 hover:bg-gray-50"
          >
            ← Anterior
          </a>
          <a href={`/entrenador/cuadrante${sufijoFiltros ? '?' + sufijoFiltros.slice(1) : ''}`} className="text-sm border border-gray-300 bg-white rounded-full px-3 py-1.5 hover:bg-gray-50">
            Esta semana
          </a>
          <a
            href={`/entrenador/cuadrante?inicio=${sumarDias(inicioSemana, 7)}${sufijoFiltros}`}
            className="text-sm border border-gray-300 bg-white rounded-full px-3 py-1.5 hover:bg-gray-50"
          >
            Siguiente →
          </a>
        </div>

        <form method="GET" className="flex flex-wrap items-end gap-2 mb-6">
          <input type="hidden" name="inicio" value={inicioSemana} />
          <div>
            <label className="block text-xs text-gray-500 mb-1">Pabellón</label>
            <select name="pabellon" defaultValue={pabellonFiltro} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white">
              <option value="">Todos</option>
              {pabellonesFiltro?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Cancha</label>
            <select name="cancha" defaultValue={canchaFiltro} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white">
              <option value="">Todas</option>
              {pabellonesFiltro?.map((p) => (p.canchas as any[])?.map((c) => (
                <option key={c.id} value={c.id}>{p.nombre} · {c.nombre}</option>
              )))}
            </select>
          </div>
          <button type="submit" className="text-sm bg-[var(--verde-oscuro)] text-white rounded-lg px-4 py-1.5 hover:bg-[var(--verde)] transition-colors">
            Filtrar
          </button>
          {(pabellonFiltro || canchaFiltro) && (
            <a href={`/entrenador/cuadrante?inicio=${inicioSemana}`} className="text-xs text-gray-500 hover:underline mb-1.5">
              Quitar filtros
            </a>
          )}
        </form>

        {error && <p className="text-sm text-[var(--rojo)] mb-4">No se ha podido cargar el cuadrante: {error.message}</p>}

        <div className="space-y-6">
          {diasDeLaSemana.map((fecha) => {
            const entradas = entradasDelDia(fecha)
            const esHoy = fecha === hoy

            const porPabellon = new Map<string, { nombre: string; canchas: Map<string, any[]> }>()
            for (const e of entradas) {
              const pabellon = e.cancha?.pabellones
              const cancha = e.cancha
              if (!pabellon || !cancha) continue
              if (!porPabellon.has(pabellon.id)) porPabellon.set(pabellon.id, { nombre: pabellon.nombre, canchas: new Map() })
              const entradaPabellon = porPabellon.get(pabellon.id)!
              if (!entradaPabellon.canchas.has(cancha.nombre)) entradaPabellon.canchas.set(cancha.nombre, [])
              entradaPabellon.canchas.get(cancha.nombre)!.push(e)
            }
            const pabellonesOrdenados = [...porPabellon.entries()].sort((a, b) => a[1].nombre.localeCompare(b[1].nombre, 'es'))

            return (
              <div key={fecha}>
                <div className="flex items-center gap-2 mb-2">
                  <p className={`text-sm font-medium ${esHoy ? 'text-[var(--verde-oscuro)]' : 'text-gray-700'}`}>
                    {NOMBRES_DIA[new Date(`${fecha}T12:00:00`).getDay()]}{' '}
                    {new Date(`${fecha}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
                  </p>
                  {esHoy && (
                    <span className="text-xs bg-[var(--verde-oscuro)] text-white rounded-full px-2 py-0.5">Hoy</span>
                  )}
                </div>

                {pabellonesOrdenados.length === 0 ? (
                  <p className="text-sm text-gray-400 mb-2">Sin entrenamientos.</p>
                ) : (
                  <div className="space-y-3">
                    {pabellonesOrdenados.map(([pabellonId, pabellon]) => {
                      const canchasOrdenadas = [...pabellon.canchas.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true, sensitivity: 'base' }))
                      return (
                        <div key={pabellonId} className="bg-white border border-[#DCEAD1] rounded-xl">
                          <p className="text-xs font-medium text-gray-600 px-4 pt-3">{pabellon.nombre}</p>
                          <div className="divide-y divide-[#EFF5EA]">
                            {canchasOrdenadas.map(([nombreCancha, entradasCancha]) => (
                              <div key={nombreCancha} className="p-4">
                                <p className="text-xs text-gray-500 mb-2">{nombreCancha}</p>
                                <div className="space-y-2">
                                  {entradasCancha
                                    .sort((a, b) => a.hora.localeCompare(b.hora))
                                    .map((e) => {
                                      const puedeActuar =
                                        usuarioId === e.equipo?.entrenador_principal_id ||
                                        usuarioId === e.equipo?.entrenador_secundario_id ||
                                        usuarioId === e.entrenadorId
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

                                      return (
                                        <div key={`${e.tipo}-${e.id}`} className="flex items-start gap-3 text-sm">
                                          <div className="w-24 shrink-0">
                                            <span className="text-gray-500 block">{e.hora}</span>
                                            {e.duracionMin && (
                                              <span className="text-[10px] text-gray-400 bg-gray-100 rounded px-1.5 py-0.5 inline-block mt-1">
                                                {e.duracionMin} min
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <span className="font-medium">{e.equipo?.nombre ?? '—'}</span>
                                              <span
                                                className={`text-xs rounded-md px-1.5 py-0.5 ${claseTipoLiga(e.equipo?.tipo_liga)}`}
                                              >
                                                {etiquetaDe(TIPOS_LIGA, e.equipo?.tipo_liga)}
                                              </span>
                                              <span className="text-xs bg-gray-100 text-gray-600 rounded-md px-1.5 py-0.5">
                                                {etiquetaDe(CATEGORIAS, e.equipo?.categoria)}
                                              </span>
                                              <span
                                                className={`text-xs rounded-md px-1.5 py-0.5 ${
                                                  e.tipo === 'recurrente' ? 'bg-gray-100 text-gray-600' : 'bg-purple-50 text-purple-700'
                                                }`}
                                              >
                                                {e.tipo === 'recurrente' ? 'Planificado' : 'Puntual'}
                                              </span>
                                              {e.cancelada && (
                                                <span className="text-xs rounded-md px-1.5 py-0.5 bg-red-50 text-[var(--rojo)]">
                                                  Cancelado
                                                </span>
                                              )}
                                            </div>
                                            <p className="text-xs text-gray-500 mt-0.5">
                                              {e.entrenadorRol}
                                              {e.entrenadorRol !== 'Sin asignar' && `: ${e.entrenadorNombre ?? '—'}`}
                                            </p>
                                            {e.cancelada && (
                                              <p className="text-xs text-gray-500 mt-0.5">
                                                Motivo: {etiquetaMotivoCancelacion(e.motivoCancelacion)}
                                              </p>
                                            )}
                                          </div>
                                          {puedeActuar && (
                                            e.cancelada ? (
                                              e.huecoLibre ? (
                                                <BotonDeshacerCuadrante objetivo={objetivo} contexto={contexto} />
                                              ) : (
                                                <span className="text-[10px] text-gray-400 shrink-0 mt-1">Hueco ocupado</span>
                                              )
                                            ) : (
                                              e.estadoSesion !== 'finalizada' && (
                                                <BotonCancelarCuadrante objetivo={objetivo} contexto={contexto} />
                                              )
                                            )
                                          )}
                                        </div>
                                      )
                                    })}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

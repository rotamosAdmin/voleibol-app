import Link from 'next/link'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { TIPOS_LIGA, CATEGORIAS, etiquetaDe, claseTipoLiga } from '@/lib/clasificacionEquipos'
import { etiquetaMotivoCancelacion } from '@/lib/motivosCancelacion'
import { rolEntrenadorEquipo } from '@/lib/rolEntrenador'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'
import BotonBorrarPuntual from './BotonBorrarPuntual'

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
  const diasDesdeElLunes = (d.getDay() + 6) % 7 // getDay(): 0=domingo
  return sumarDias(fechaISO, -diasDesdeElLunes)
}

export default async function PaginaCuadrante({
  searchParams,
}: {
  searchParams: Promise<{ inicio?: string; pabellon?: string; cancha?: string }>
}) {
  const sp = await searchParams
  const { fechaISO: hoy } = fechaHoyEnZonaClub()
  const inicioSemana = sp.inicio || lunesDeLaSemana(hoy)
  const finSemana = sumarDias(inicioSemana, 6)
  const pabellonFiltro = sp.pabellon || ''
  const canchaFiltro = sp.cancha || ''

  const diasDeLaSemana = Array.from({ length: 7 }, (_, i) => sumarDias(inicioSemana, i))

  const sufijoFiltros =
    (pabellonFiltro ? `&pabellon=${pabellonFiltro}` : '') +
    (canchaFiltro ? `&cancha=${canchaFiltro}` : '')

  // supabase (SDK) se conserva solo para la RPC nombres_perfiles de más
  // abajo — fuera de alcance de la 120.2, que solo migra la resolución de
  // identidad.
  const supabase = await crearClienteSupabaseServidor()
  const usuarioId = await obtenerUsuarioActual()

  const datos = usuarioId
    ? await conTransaccion(async (client) => {
        const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
        if (!adminRows[0]?.es_admin) {
          return { pabellonesFiltroSinOrdenar: [] as any[], horarios: [] as any[], puntuales: [] as any[], ocurrenciasCanceladas: [] as any[], sesionesMaterializadas: [] as any[], error: { message: 'Solo un administrador puede ver esto' } }
        }

        const { rows: pabellonesRows } = await client.query('select id, nombre from pabellones order by nombre')
        const { rows: canchasSimples } = await client.query('select id, nombre, pabellon_id from canchas')
        const pabellonesFiltroSinOrdenar = pabellonesRows.map((p: any) => ({
          ...p,
          canchas: canchasSimples.filter((c: any) => c.pabellon_id === p.id).map((c: any) => ({ id: c.id, nombre: c.nombre })),
        }))

        const { rows: horariosRows } = await client.query(
          `select
             h.id, h.dia_semana, h.hora_inicio, h.duracion_minutos, h.vigente_desde, h.vigente_hasta, h.entrenador_habitual_id,
             eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga, eq.categoria as equipo_categoria,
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
            id: h.equipo_id, nombre: h.equipo_nombre, tipo_liga: h.equipo_tipo_liga, categoria: h.equipo_categoria,
            entrenador_principal_id: h.equipo_entrenador_principal_id, entrenador_secundario_id: h.equipo_entrenador_secundario_id,
          },
          canchas: { id: h.cancha_id, nombre: h.cancha_nombre, pabellones: { id: h.pabellon_id, nombre: h.pabellon_nombre } },
        }))

        const { rows: puntualesRows } = await client.query(
          `select
             s.id, s.fecha_hora, s.duracion_minutos, s.balones_perdidos, s.estado, s.motivo_cancelacion, s.entrenador_real_id,
             eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga, eq.categoria as equipo_categoria,
             eq.entrenador_principal_id as equipo_entrenador_principal_id, eq.entrenador_secundario_id as equipo_entrenador_secundario_id,
             ca.id as cancha_id, ca.nombre as cancha_nombre, pa.id as pabellon_id, pa.nombre as pabellon_nombre
           from sesiones s
           join equipos eq on eq.id = s.equipo_id
           left join canchas ca on ca.id = s.cancha_id
           left join pabellones pa on pa.id = ca.pabellon_id
           where s.horario_planificado_id is null
             and s.fecha_hora >= $1 and s.fecha_hora < $2`,
          [`${inicioSemana}T00:00:00`, `${sumarDias(finSemana, 1)}T00:00:00`]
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
            id: s.equipo_id, nombre: s.equipo_nombre, tipo_liga: s.equipo_tipo_liga, categoria: s.equipo_categoria,
            entrenador_principal_id: s.equipo_entrenador_principal_id, entrenador_secundario_id: s.equipo_entrenador_secundario_id,
          },
          canchas: { id: s.cancha_id, nombre: s.cancha_nombre, pabellones: { id: s.pabellon_id, nombre: s.pabellon_nombre } },
          incidencias: incidenciasPuntuales.filter((i: any) => i.sesion_id === s.id).map((i: any) => ({ id: i.id, estado: i.estado })),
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
              'select id, estado, motivo_cancelacion, horario_planificado_id, fecha_hora, entrenador_real_id from sesiones where horario_planificado_id = any($1::uuid[]) and fecha_hora >= $2 and fecha_hora < $3',
              [horarioIds, `${inicioSemana}T00:00:00`, `${sumarDias(finSemana, 1)}T00:00:00`]
            )
          : { rows: [] as any[] }

        return { pabellonesFiltroSinOrdenar, horarios, puntuales, ocurrenciasCanceladas, sesionesMaterializadas, error: null as { message: string } | null }
      }, usuarioId)
    : { pabellonesFiltroSinOrdenar: [] as any[], horarios: [] as any[], puntuales: [] as any[], ocurrenciasCanceladas: [] as any[], sesionesMaterializadas: [] as any[], error: null as { message: string } | null }

  const { pabellonesFiltroSinOrdenar, horarios, puntuales, ocurrenciasCanceladas, sesionesMaterializadas } = datos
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
  // materializada) se resuelve con nombres_perfiles() en vez de un join
  // embebido a "perfiles" — mismo criterio que app/entrenador/cuadrante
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
      ].filter(Boolean)
    ),
  ]
  const { data: nombresEntrenadores } =
    idsEntrenadores.length > 0
      ? await supabase.rpc('nombres_perfiles', { p_ids: idsEntrenadores })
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
      duracionMin,
      tipo: 'puntual' as const,
      equipo: (s as any).equipos,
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
        return {
          id: h.id,
          hora: `${inicio}–${fin}`,
          duracionMin,
          tipo: 'recurrente' as const,
          equipo: h.equipos,
          entrenadorNombre: nombrePorEntrenadorId.get(entrenadorId) ?? null,
          entrenadorRol: rolEntrenadorEquipo(entrenadorId, {
            entrenador_principal_id: h.equipos?.entrenador_principal_id ?? null,
            entrenador_secundario_id: h.equipos?.entrenador_secundario_id ?? null,
          }),
          cancha: h.canchas,
          cancelada,
          motivoCancelacion,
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
    <div>
      <h2 className="font-display uppercase tracking-wide font-semibold text-[var(--tinta)] mb-1">Cuadrante de entrenamientos</h2>
      <p className="text-sm text-gray-500 mb-4">
        {new Date(`${inicioSemana}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
        {' – '}
        {new Date(`${finSemana}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
      </p>

      <div className="flex gap-2 mb-3">
        <Link href={`/admin/cuadrante?inicio=${sumarDias(inicioSemana, -7)}${sufijoFiltros}`} className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 hover:bg-[var(--verde-claro)] transition-colors">
          ← Semana anterior
        </Link>
        <Link href={`/admin/cuadrante${sufijoFiltros ? '?' + sufijoFiltros.slice(1) : ''}`} className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 hover:bg-[var(--verde-claro)] transition-colors">
          Semana actual
        </Link>
        <Link href={`/admin/cuadrante?inicio=${sumarDias(inicioSemana, 7)}${sufijoFiltros}`} className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 hover:bg-[var(--verde-claro)] transition-colors">
          Semana siguiente →
        </Link>
      </div>

      <form method="GET" className="flex flex-wrap items-end gap-2 mb-3">
        <input type="hidden" name="inicio" value={inicioSemana} />
        <div>
          <label className="block text-xs text-gray-500 mb-1">Pabellón</label>
          <select name="pabellon" defaultValue={pabellonFiltro} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm">
            <option value="">Todos</option>
            {pabellonesFiltro?.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Cancha</label>
          <select name="cancha" defaultValue={canchaFiltro} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm">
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
          <Link href={`/admin/cuadrante?inicio=${inicioSemana}`} className="text-xs text-gray-500 hover:underline mb-1.5">
            Quitar filtros
          </Link>
        )}
      </form>

      <div className="flex gap-3 mb-6">
        <a href="/api/exportar-horarios" className="text-xs text-[var(--verde-oscuro)] hover:underline">
          ⬇ Exportar la plantilla semanal completa (CSV)
        </a>
        <Link href="/admin/cuadrante/importar" className="text-xs text-[var(--verde-oscuro)] hover:underline">
          ⬆ Importar horarios planificados desde CSV
        </Link>
      </div>

      {error && <p className="text-sm text-[var(--rojo)] mb-4">No se ha podido cargar el cuadrante: {error.message}</p>}

      <div className="space-y-8">
        {diasDeLaSemana.map((fecha) => {
          const entradas = entradasDelDia(fecha)
          const esHoy = fecha === hoy

          // Agrupar las entradas de este día por pabellón -> cancha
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
                {esHoy && <span className="text-xs bg-[var(--verde-oscuro)] text-white hover:bg-[var(--verde)] transition-colors rounded-md px-2 py-0.5">Hoy</span>}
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
                        <div className="divide-y">
                          {canchasOrdenadas.map(([nombreCancha, entradasCancha]) => (
                            <div key={nombreCancha} className="p-4">
                              <p className="text-xs text-gray-500 mb-2">{nombreCancha}</p>
                              <div className="space-y-2">
                                {entradasCancha
                                  .sort((a, b) => a.hora.localeCompare(b.hora))
                                  .map((e) => (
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
                                          <Link href={`/admin/equipos/${e.equipo?.id}`} className="font-medium hover:underline">
                                            {e.equipo?.nombre ?? '—'}
                                          </Link>
                                          <span className={`text-xs rounded-md px-1.5 py-0.5 ${claseTipoLiga(e.equipo?.tipo_liga)}`}>
                                            {etiquetaDe(TIPOS_LIGA, e.equipo?.tipo_liga)}
                                          </span>
                                          <span className="text-xs bg-gray-100 text-gray-600 rounded-md px-1.5 py-0.5">
                                            {etiquetaDe(CATEGORIAS, e.equipo?.categoria)}
                                          </span>
                                          <span className={`text-xs rounded-md px-1.5 py-0.5 ${e.tipo === 'recurrente' ? 'bg-gray-100 text-gray-600' : 'bg-purple-50 text-purple-700'}`}>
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
                                      {e.tipo === 'puntual' && (
                                        <BotonBorrarPuntual
                                          sesionId={e.id}
                                          balonesPerdidos={e.balonesPerdidos ?? 0}
                                          incidenciasAbiertas={e.incidenciasAbiertas ?? 0}
                                        />
                                      )}
                                    </div>
                                  ))}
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

      <p className="text-xs text-gray-400 mt-8">
        Los horarios planificados se crean y editan desde la ficha de cada equipo, en{' '}
        <Link href="/admin/equipos" className="underline">Equipos</Link>.
      </p>
    </div>
  )
}

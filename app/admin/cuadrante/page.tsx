import Link from 'next/link'
import { textoContraRival } from '@/lib/partidos/descanso'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias } from '@/lib/zonaHoraria'
import { coloresTipoLiga } from '@/lib/clasificacionEquipos'
import { etiquetaMotivoCancelacion } from '@/lib/motivosCancelacion'
import { rolEntrenadorEquipo } from '@/lib/rolEntrenador'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'
import { DURACION_PARTIDO_MINUTOS_POR_DEFECTO } from '@/lib/duracionPartido'
import {
  aMinutos,
  minutosAHora,
  lunesDeLaSemana,
  obtenerHorariosYEstadoReal,
  obtenerPabellonesConCanchas,
  mapaNombresEntrenadores,
  entradasRecurrentesDelDia,
  mapaSesionesPorOcurrencia,
  type CanchaCuadrante,
  type EntradaRecurrente,
  type FilaPartidoCuadrante,
  ocupaCancha,
  type HorarioSemana,
  type OcurrenciaCancelada,
  type SesionMaterializada,
} from '@/lib/calendario/construirSemanaCuadrante'
import PageHeader from '@/components/ui/PageHeader'
import WeekGrid from '@/components/ui/WeekGrid'
import TrainingCard from '@/components/ui/TrainingCard'
import SelectorSemanaCuadrante from '@/components/cuadrante/SelectorSemanaCuadrante'
import FiltrosCuadrante from '@/components/cuadrante/FiltrosCuadrante'
import LeyendaTiposLiga from '@/components/cuadrante/LeyendaTiposLiga'
import EtiquetaDiaCuadrante from '@/components/cuadrante/EtiquetaDiaCuadrante'
import BotonBorrarPuntual from './BotonBorrarPuntual'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'

/*
 * Techdebt #697: tipos de fila de las consultas propias de esta pantalla y
 * de las entradas que monta. `fecha_hora` llega como texto
 * (`lib/db/pool.ts` no convierte timestamptz).
 */

/** Fila de un entrenamiento puntual de la semana, con su equipo y su cancha/pabellón. */
type FilaPuntual = {
  id: string
  fecha_hora: string
  duracion_minutos: number | null
  balones_perdidos: number
  estado: string
  motivo_cancelacion: string | null
  entrenador_real_id: string | null
  equipo_id: string
  equipo_nombre: string
  equipo_tipo_liga: string | null
  equipo_categoria: string | null
  equipo_temporada_id: string
  equipo_entrenador_principal_id: string | null
  equipo_entrenador_secundario_id: string | null
  // left join: nulos si el evento no tuviera cancha.
  cancha_id: string | null
  cancha_nombre: string | null
  pabellon_id: string | null
  pabellon_nombre: string | null
}

type Puntual = {
  id: string
  fecha_hora: string
  duracion_minutos: number | null
  balones_perdidos: number
  estado: string
  motivo_cancelacion: string | null
  entrenador_real_id: string | null
  equipos: HorarioSemana['equipos']
  canchas: CanchaCuadrante
  incidencias: { id: string; estado: string }[]
}

type Partido = {
  id: string
  rival: string
  es_local: boolean
  lugar: string | null
  jornada: string | null
  competicion: string | null
  estado: string
  entrenador_id: string | null
  fecha_hora: string
  duracion_minutos: number | null
  equipos: { id: string; nombre: string; tipo_liga: string | null; categoria: string | null }
  canchas: CanchaCuadrante
}

type EntradaPuntual = {
  id: string
  hora: string
  inicioMinutos: number
  finMinutos: number
  duracionMin: number
  tipo: 'puntual'
  equipo: Puntual['equipos']
  entrenadorId: string | null
  entrenadorNombre: string | null
  entrenadorRol: ReturnType<typeof rolEntrenadorEquipo>
  cancha: CanchaCuadrante
  balonesPerdidos: number
  incidenciasAbiertas: number
  cancelada: boolean
  motivoCancelacion: string | null
}

type EntradaPartido = {
  id: string
  hora: string
  inicioMinutos: number
  finMinutos: number
  duracionMin: number
  tipo: 'partido'
  equipo: Partido['equipos']
  rival: string
  esLocal: boolean
  lugar: string | null
  estado: string
  entrenadorId: string | null
  entrenadorNombre: string | null
  cancha: CanchaCuadrante
}

type DatosCuadrante = {
  pabellonesFiltroSinOrdenar: Awaited<ReturnType<typeof obtenerPabellonesConCanchas>>
  horarios: HorarioSemana[]
  puntuales: Puntual[]
  partidos: Partido[]
  ocurrenciasCanceladas: OcurrenciaCancelada[]
  sesionesMaterializadas: SesionMaterializada[]
  nombrePorEntrenadorId: Map<string, string>
  error: { message: string } | null
}

const DATOS_VACIOS: Omit<DatosCuadrante, 'nombrePorEntrenadorId' | 'error'> = {
  pabellonesFiltroSinOrdenar: [], horarios: [], puntuales: [], partidos: [],
  ocurrenciasCanceladas: [], sesionesMaterializadas: [],
}

export default async function PaginaCuadrante({
  searchParams,
}: {
  searchParams: Promise<{ inicio?: string; pabellon?: string; cancha?: string; entrenador?: string; partidos?: string }>
}) {
  await exigirPermiso('gestionarDeportivo')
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

  const usuarioId = await obtenerUsuarioActual()
  const { rows: entrenadoresFiltro } = usuarioId
    ? await conTransaccion((client) => client.query<{ id: string; nombre: string }>('select * from entrenadores_activos()'), usuarioId)
    : { rows: [] as { id: string; nombre: string }[] }

  const datos: DatosCuadrante = usuarioId
    ? await conTransaccion(async (client): Promise<DatosCuadrante> => {
        if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) {
          return {
            ...DATOS_VACIOS,
            nombrePorEntrenadorId: new Map<string, string>(),
            error: { message: 'Solo un administrador puede ver esto' },
          }
        }

        const pabellonesFiltroSinOrdenar = await obtenerPabellonesConCanchas(client)

        const { rows: puntualesRows } = await client.query<FilaPuntual>(
          `select
             s.id, e.fecha_hora, e.duracion_minutos, s.balones_perdidos, s.estado, e.motivo_cancelacion, s.entrenador_real_id,
             eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga, eq.categoria as equipo_categoria, eq.temporada_id as equipo_temporada_id,
             eq.entrenador_principal_id as equipo_entrenador_principal_id, eq.entrenador_secundario_id as equipo_entrenador_secundario_id,
             ca.id as cancha_id, ca.nombre as cancha_nombre, pa.id as pabellon_id, pa.nombre as pabellon_nombre
           from sesiones s
           join eventos e on e.id = s.evento_id
           join equipos eq on eq.id = e.equipo_id
           left join canchas ca on ca.id = e.cancha_id
           left join pabellones pa on pa.id = coalesce(ca.pabellon_id, e.pabellon_id)
           where e.horario_planificado_id is null
             and e.fecha_hora >= $1 and e.fecha_hora < $2`,
          [construirFechaHora(inicioSemana, '00:00'), construirFechaHora(sumarDias(finSemana, 1), '00:00')]
        )
        const idsPuntuales = puntualesRows.map((s) => s.id)
        const { rows: incidenciasPuntuales } = idsPuntuales.length > 0
          ? await client.query<{ sesion_id: string; id: string; estado: string }>(
              'select sesion_id, id, estado from incidencias where sesion_id = any($1::uuid[])',
              [idsPuntuales]
            )
          : { rows: [] as { sesion_id: string; id: string; estado: string }[] }
        const puntuales: Puntual[] = puntualesRows.map((s) => ({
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
        const { rows: partidosRows } = await client.query<FilaPartidoCuadrante>(
          `select
             pa.id, pa.rival, pa.es_local, pa.lugar, pa.jornada, pa.competicion, pa.estado, coalesce(pa.entrenador_real_id, pa.entrenador_id) as entrenador_id,
             e.fecha_hora, e.duracion_minutos,
             eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga, eq.categoria as equipo_categoria,
             ca.id as cancha_id, ca.nombre as cancha_nombre, pab.id as pabellon_id, pab.nombre as pabellon_nombre,
             array(select canchas_ocupadas_evento(e.id)) as canchas_ocupadas
           from partidos pa
           join eventos e on e.id = pa.evento_id
           join equipos eq on eq.id = e.equipo_id
           left join canchas ca on ca.id = e.cancha_id
           left join pabellones pab on pab.id = coalesce(ca.pabellon_id, e.pabellon_id)
           where e.fecha_hora >= $1 and e.fecha_hora < $2
             and not pa.fecha_por_confirmar`,
          [construirFechaHora(inicioSemana, '00:00'), construirFechaHora(sumarDias(finSemana, 1), '00:00')]
        )
        const partidos: Partido[] = partidosRows.map((p) => ({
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
      }, usuarioId)
    : {
        ...DATOS_VACIOS,
        nombrePorEntrenadorId: new Map<string, string>(),
        error: null,
      }

  const { pabellonesFiltroSinOrdenar, horarios, puntuales, partidos, ocurrenciasCanceladas, sesionesMaterializadas, nombrePorEntrenadorId } = datos
  const pabellonesFiltro = ordenarPabellonesConCanchas(pabellonesFiltroSinOrdenar)
  const errorHorarios = datos.error
  const errorPuntuales = datos.error

  const ocurrenciasCanceladasPorClave = new Map(
    ocurrenciasCanceladas.map((o) => [`${o.horario_planificado_id}_${o.fecha}`, o.motivo] as const)
  )
  const sesionesPorOcurrencia = mapaSesionesPorOcurrencia(sesionesMaterializadas)

  const error = errorHorarios || errorPuntuales

  // Entradas puntuales agrupadas por fecha (YYYY-MM-DD)
  const puntualesPorFecha = new Map<string, EntradaPuntual[]>()
  for (const s of puntuales) {
    // Día en Europe/Madrid, no slice(0, 10) en UTC: un puntual de madrugada
    // caería en el día anterior (issue #700, mismo hallazgo que la #454).
    const fecha = fechaHoyEnZonaClub(new Date(s.fecha_hora)).fechaISO
    if (!puntualesPorFecha.has(fecha)) puntualesPorFecha.set(fecha, [])
    const incidenciasAbiertas = (s.incidencias ?? []).filter((i) => i.estado === 'abierta').length
    const entrenadorId = s.entrenador_real_id ?? null
    const inicio = new Date(s.fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
    const duracionMin = s.duracion_minutos ?? 90
    const fin = minutosAHora(aMinutos(inicio) + duracionMin)
    puntualesPorFecha.get(fecha)!.push({
      id: s.id,
      hora: `${inicio}–${fin}`,
      inicioMinutos: aMinutos(inicio),
      finMinutos: aMinutos(inicio) + duracionMin,
      duracionMin,
      tipo: 'puntual',
      equipo: s.equipos,
      entrenadorId,
      entrenadorNombre: entrenadorId ? nombrePorEntrenadorId.get(entrenadorId) ?? null : null,
      entrenadorRol: rolEntrenadorEquipo(entrenadorId, {
        entrenador_principal_id: s.equipos?.entrenador_principal_id ?? null,
        entrenador_secundario_id: s.equipos?.entrenador_secundario_id ?? null,
      }),
      cancha: s.canchas,
      balonesPerdidos: s.balones_perdidos ?? 0,
      incidenciasAbiertas,
      cancelada: s.estado === 'cancelada',
      motivoCancelacion: s.motivo_cancelacion,
    })
  }

  // Partidos agrupados por fecha (YYYY-MM-DD) — issue #348. La duración es
  // siempre una estimación (ver lib/duracionPartido.ts): un partido no
  // guarda `eventos.duracion_minutos`.
  const partidosPorFecha = new Map<string, EntradaPartido[]>()
  for (const p of partidos) {
    // Mismo motivo que los puntuales (issue #700).
    const fecha = fechaHoyEnZonaClub(new Date(p.fecha_hora)).fechaISO
    if (!partidosPorFecha.has(fecha)) partidosPorFecha.set(fecha, [])
    const entrenadorId = p.entrenador_id ?? null
    const inicio = new Date(p.fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
    const duracionMin = p.duracion_minutos ?? DURACION_PARTIDO_MINUTOS_POR_DEFECTO
    const fin = minutosAHora(aMinutos(inicio) + duracionMin)
    partidosPorFecha.get(fecha)!.push({
      id: p.id,
      hora: `${inicio}–${fin}`,
      inicioMinutos: aMinutos(inicio),
      finMinutos: aMinutos(inicio) + duracionMin,
      duracionMin,
      tipo: 'partido',
      equipo: p.equipos,
      rival: p.rival,
      esLocal: p.es_local,
      lugar: p.lugar,
      estado: p.estado,
      entrenadorId,
      entrenadorNombre: entrenadorId ? nombrePorEntrenadorId.get(entrenadorId) ?? null : null,
      cancha: p.canchas,
    })
  }

  function entradasDelDia(fecha: string) {
    const recurrentesDelDia = entradasRecurrentesDelDia(fecha, horarios, {
      sesionesPorOcurrencia,
      motivoOcurrenciaPorClave: ocurrenciasCanceladasPorClave,
      nombrePorEntrenadorId,
    })

    const todas: (EntradaRecurrente | EntradaPuntual | EntradaPartido)[] = [
      ...recurrentesDelDia,
      ...(puntualesPorFecha.get(fecha) ?? []),
      ...(mostrarPartidos ? partidosPorFecha.get(fecha) ?? [] : []),
    ]

    return todas.filter((e) => {
      if (pabellonFiltro && e.cancha?.pabellones?.id !== pabellonFiltro) return false
      if (canchaFiltro && !ocupaCancha(e.cancha, canchaFiltro)) return false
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
      etiqueta: <EtiquetaDiaCuadrante fecha={fecha} esHoy={esHoy} />,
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
              equipoNombre={esPartido ? textoContraRival(e.equipo?.nombre ?? '—', e.rival) : e.equipo?.nombre ?? '—'}
              equipoHref={!esPartido && e.equipo?.id && e.equipo?.temporada_id ? `/admin/temporadas/${e.equipo.temporada_id}/equipos/${e.equipo.id}` : undefined}
              pabellonNombre={
                esPartido
                  ? textoLugarPartido({ esLocal: e.esLocal, pabellonNombre: e.cancha?.pabellones?.nombre, canchaNombre: e.cancha?.nombre, lugar: e.lugar })
                  : e.cancha?.pabellones?.nombre ?? null
              }
              canchaNombre={e.tipo === 'recurrente' ? e.canchaNombre ?? e.cancha?.nombre ?? null : esPartido ? null : e.cancha?.nombre ?? null}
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

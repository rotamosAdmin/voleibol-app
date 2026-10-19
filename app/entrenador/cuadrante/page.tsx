import { redirect } from 'next/navigation'
import { textoContraRival } from '@/lib/partidos/descanso'
import { Lock } from 'lucide-react'
import { conTransaccion } from '@/lib/db/conTransaccion'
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
  type EntradaRecurrenteConAcciones,
  type FilaPartidoCuadrante,
  ocupaCancha,
  type FilaPuntualCuadrante,
} from '@/lib/calendario/construirSemanaCuadrante'
import PageHeader from '@/components/ui/PageHeader'
import WeekGrid from '@/components/ui/WeekGrid'
import TrainingCard from '@/components/ui/TrainingCard'
import SelectorSemanaCuadrante from '@/components/cuadrante/SelectorSemanaCuadrante'
import FiltrosCuadrante from '@/components/cuadrante/FiltrosCuadrante'
import LeyendaTiposLiga from '@/components/cuadrante/LeyendaTiposLiga'
import EtiquetaDiaCuadrante from '@/components/cuadrante/EtiquetaDiaCuadrante'
import BotonCancelarCuadrante from './BotonCancelarCuadrante'
import BotonDeshacerCuadrante from './BotonDeshacerCuadrante'
import type { ObjetivoCancelacion } from './actions'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { entrenamientoTerminado } from '@/lib/entrenamientoTerminado'

/*
 * Techdebt #697: tipos de los partidos y de las entradas que monta esta
 * pantalla. `fecha_hora` llega como texto (`lib/db/pool.ts` no convierte
 * timestamptz).
 */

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
  equipos: { nombre: string; tipo_liga: string | null; categoria: string | null }
  canchas: CanchaCuadrante
}

type EntradaPuntual = {
  id: string
  sesionId: string
  estadoSesion: string
  hora: string
  inicioMinutos: number
  finMinutos: number
  duracionMin: number
  duracionMinutosEmail: number
  fechaHoraISO: string
  tipo: 'puntual'
  cancelada: boolean
  motivoCancelacion: string | null
  huecoLibre: boolean | undefined
  equipo: {
    nombre: string
    tipo_liga: string | null
    categoria: string | null
    entrenador_principal_id: string | null
    entrenador_secundario_id: string | null
  }
  entrenadorId: string | null
  entrenadorNombre: string | null
  entrenadorRol: ReturnType<typeof rolEntrenadorEquipo>
  cancha: CanchaCuadrante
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

export default async function PaginaCuadranteEntrenador({
  searchParams,
}: {
  searchParams: Promise<{ inicio?: string; pabellon?: string; cancha?: string; entrenador?: string; partidos?: string }>
}) {
  const sp = await searchParams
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

  const {
    pabellonesFiltroSinOrdenar,
    horarios,
    ocurrenciasCanceladas,
    sesionesMaterializadas,
    partidos,
    puntuales,
    entrenadoresFiltro,
    nombrePorEntrenadorId,
    huecoLibrePorSesion,
    huecoLibrePorOcurrencia,
  } = await conTransaccion(async (client) => {
    const { rows: puntuales } = await client.query<FilaPuntualCuadrante>(
      'select * from cuadrante_entrenamientos_puntuales($1, $2)',
      [inicioSemana, finSemana]
    )

    const { rows: entrenadoresFiltro } = await client.query<{ id: string; nombre: string }>('select * from entrenadores_activos()')

    const pabellonesFiltroSinOrdenar = await obtenerPabellonesConCanchas(client)

    const { horarios, ocurrenciasCanceladas, sesionesMaterializadas } = await obtenerHorariosYEstadoReal(client, {
      inicioSemana,
      finSemana,
      usuarioId,
      filtrarVisibilidadEntrenador: true,
    })

    // Issue #476: los partidos de la semana se ven sin filtrar por
    // entrenador, igual que el resto del Cuadrante (horarios_planificados
    // no filtra por entrenador — cualquiera tiene acceso a todo el club).
    // Antes (issue #348) replicaba a mano la policy real de SELECT de
    // "partidos" (entrenador_id = app_current_user_id() o admin), pero esa
    // restricción no corresponde en esta pantalla — sigue viva para
    // "Tus partidos" (issue #347, app/entrenador/partido/page.tsx), donde sí
    // aplica. conTransaccion no hereda RLS (techdebt #171).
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
        nombre: p.equipo_nombre, tipo_liga: p.equipo_tipo_liga, categoria: p.equipo_categoria,
      },
      canchas: { id: p.cancha_id, nombre: p.cancha_nombre, pabellones: { id: p.pabellon_id, nombre: p.pabellon_nombre }, ocupadas: p.canchas_ocupadas },
    }))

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
      ...horarios.flatMap((h) => [
        h.equipos?.entrenador_principal_id,
        h.equipos?.entrenador_secundario_id,
        h.entrenador_habitual_id,
      ]),
      ...sesionesMaterializadas.map((s) => s.entrenador_real_id),
      ...puntuales.flatMap((p) => [
        p.equipo_entrenador_principal_id,
        p.equipo_entrenador_secundario_id,
        p.entrenador_real_id,
      ]),
      ...partidos.map((p) => p.entrenador_id),
    ]
    const nombrePorEntrenadorId = await mapaNombresEntrenadores(client, idsEntrenadores)

    // "Deshacer" solo se ofrece mientras nadie más haya ocupado el hueco —
    // mismo criterio que en la lista de hoy y en la pantalla de sesión (ver
    // issue #4). Se calcula aquí, de una vez, para no lanzar una consulta por
    // fila al renderizar. Secuencial (no Promise.all): una única conexión
    // `pg` no admite consultas concurrentes sobre el mismo `client`.
    const idsCanceladosMaterializados = [
      ...sesionesMaterializadas.filter((s) => s.estado === 'cancelada').map((s) => s.id),
      ...puntuales.filter((p) => p.estado === 'cancelada').map((p) => p.id),
    ]
    const huecoLibrePorSesion = new Map<string, boolean>()
    for (const id of idsCanceladosMaterializados) {
      const { rows } = await client.query<{ sigue_en_conflicto: boolean }>(
        'select sesion_sigue_en_conflicto($1) as sigue_en_conflicto',
        [id]
      )
      huecoLibrePorSesion.set(id, !rows[0]?.sigue_en_conflicto)
    }

    const huecoLibrePorOcurrencia = new Map<string, boolean>()
    for (const o of ocurrenciasCanceladas) {
      const horario = horarios.find((h) => h.id === o.horario_planificado_id)
      if (!horario) continue
      const fechaHoraISO = construirFechaHora(o.fecha, horario.hora_inicio.slice(0, 5))
      const { rows: conflictos } = await client.query(
        'select * from comprobar_conflicto_horario($1, $2, $3)',
        [horario.canchas.id, fechaHoraISO, horario.duracion_minutos ?? 90]
      )
      huecoLibrePorOcurrencia.set(`${o.horario_planificado_id}_${o.fecha}`, conflictos.length === 0)
    }

    return {
      pabellonesFiltroSinOrdenar, horarios, ocurrenciasCanceladas, sesionesMaterializadas, partidos,
      puntuales, entrenadoresFiltro, nombrePorEntrenadorId, huecoLibrePorSesion, huecoLibrePorOcurrencia,
    }
  }, usuarioId)

  const pabellonesFiltro = ordenarPabellonesConCanchas(pabellonesFiltroSinOrdenar)

  const motivoOcurrenciaPorClave = new Map(
    ocurrenciasCanceladas.map((o) => [`${o.horario_planificado_id}_${o.fecha}`, o.motivo] as const)
  )
  const sesionesPorOcurrencia = mapaSesionesPorOcurrencia(sesionesMaterializadas)

  const puntualesPorFecha = new Map<string, EntradaPuntual[]>()
  for (const s of puntuales) {
    // Día en Europe/Madrid, no slice(0, 10) en UTC: un puntual de madrugada
    // caería en el día anterior (issue #700, mismo hallazgo que la #454).
    const fecha = fechaHoyEnZonaClub(new Date(s.fecha_hora)).fechaISO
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
      sesionId: s.id,
      estadoSesion: s.estado,
      hora: `${inicio}–${fin}`,
      inicioMinutos: aMinutos(inicio),
      finMinutos: aMinutos(inicio) + duracionMin,
      duracionMin,
      duracionMinutosEmail: duracionMin,
      fechaHoraISO: s.fecha_hora,
      tipo: 'puntual',
      cancelada,
      motivoCancelacion: s.motivo_cancelacion,
      huecoLibre: cancelada ? huecoLibrePorSesion.get(s.id) : undefined,
      equipo: {
        nombre: s.equipo_nombre,
        tipo_liga: s.equipo_tipo_liga,
        categoria: s.equipo_categoria,
        ...equipoParaRol,
      },
      entrenadorId,
      entrenadorNombre: entrenadorId ? nombrePorEntrenadorId.get(entrenadorId) ?? null : null,
      entrenadorRol: rolEntrenadorEquipo(entrenadorId, equipoParaRol),
      cancha: { id: s.cancha_id, nombre: s.cancha_nombre, pabellones: { id: s.pabellon_id, nombre: s.pabellon_nombre } },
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
      motivoOcurrenciaPorClave,
      nombrePorEntrenadorId,
      huecoLibrePorSesion,
      huecoLibrePorOcurrencia,
      paraAcciones: true,
    })

    const todas: (EntradaRecurrenteConAcciones | EntradaPuntual | EntradaPartido)[] = [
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

  const hrefSemana = (inicio: string) => `/entrenador/cuadrante?inicio=${inicio}${sufijoFiltros}`
  const rangoTexto =
    `${new Date(`${inicioSemana}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}` +
    ` – ${new Date(`${finSemana}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`

  // Cancelar/deshacer de un entrenamiento (recurrente o puntual); un partido
  // no tiene acciones aquí.
  function accionesEntrenamiento(e: EntradaRecurrenteConAcciones | EntradaPuntual) {
    // Bugfix #146: un entrenamiento terminado se queda como esté — ni
    // cancelar ni deshacer.
    const puedeActuar =
      !entrenamientoTerminado(e.fechaHoraISO, e.duracionMinutosEmail) &&
      (usuarioId === e.equipo?.entrenador_principal_id ||
        usuarioId === e.equipo?.entrenador_secundario_id ||
        usuarioId === e.entrenadorId)
    if (!puedeActuar) return undefined

    const contexto = {
      equipoNombre: e.equipo?.nombre ?? '—',
      pabellonNombre: e.cancha?.pabellones?.nombre ?? null,
      canchaNombre: e.cancha?.nombre ?? null,
      fechaHora: e.fechaHoraISO,
      duracionMinutos: e.duracionMinutosEmail ?? null,
    }
    // Un puntual siempre tiene sesión; un recurrente, solo si ya se materializó.
    const objetivo: ObjetivoCancelacion =
      e.tipo === 'puntual'
        ? { modo: 'sesion', sesionId: e.sesionId }
        : e.sesionId
          ? { modo: 'sesion', sesionId: e.sesionId }
          : { modo: 'ocurrencia', horarioId: e.horarioId, fecha: e.fecha }
    const objetivoPareja = e.tipo === 'recurrente' ? e.objetivoPareja : null

    return e.cancelada ? (
      e.huecoLibre ? (
        <BotonDeshacerCuadrante objetivo={objetivo} objetivoPareja={objetivoPareja} contexto={contexto} />
      ) : (
        <span title="Hueco ocupado" aria-label="Hueco ocupado" className="shrink-0 text-text-secondary">
          <Lock size={14} aria-hidden="true" />
        </span>
      )
    ) : (
      e.estadoSesion !== 'finalizada' && (
        <BotonCancelarCuadrante objetivo={objetivo} objetivoPareja={objetivoPareja} contexto={contexto} />
      )
    )
  }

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
        const esPartido = e.tipo === 'partido'
        const colorLiga = coloresTipoLiga(e.equipo?.tipo_liga ?? null)

        return {
          id: `${e.tipo}-${e.id}`,
          inicioMinutos: e.inicioMinutos,
          finMinutos: e.finMinutos,
          contenido: (
            <TrainingCard
              horaInicio={e.hora.split('–')[0]}
              horaRango={e.hora}
              equipoNombre={esPartido ? textoContraRival(e.equipo?.nombre ?? '—', e.rival) : e.equipo?.nombre ?? '—'}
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
              acciones={e.tipo === 'partido' ? undefined : accionesEntrenamiento(e)}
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

      <LeyendaTiposLiga />

      <WeekGrid
        dias={mostrarPartidos ? dias : dias.filter((d) => !d.esFinDeSemana)}
        mensajeVacio={mostrarPartidos ? 'Sin entrenamientos ni partidos.' : undefined}
      />
    </div>
  )
}

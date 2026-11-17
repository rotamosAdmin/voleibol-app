import { SQL_DERBI_CLAVE, derbisDeLasClaves, sinDerbisRepetidos } from '@/lib/competiciones/derbis'
import { esEquipoDescanso, TEXTO_DESCANSA_JORNADA } from '@/lib/partidos/descanso'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias } from '@/lib/zonaHoraria'
import { obtenerZonaClub } from '@/lib/club'
import { obtenerPartidosCalendarioPorIds, type PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { sqlCompeticionVigente } from '@/lib/competiciones/reglasCompeticion'
import { nombreConPosicion } from '@/lib/partidos/posicionEquipo'
import { horaEnZona } from '@/lib/formatoFecha'
import { DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS } from '@/lib/duracionEntrenamiento'
import { aMinutos, minutosAHora } from '@/lib/minutosHorario'

export type AgendaHoyTipo = 'entrenamiento' | 'partido' | 'cancelado'

export type AgendaHoyEntrada = {
  id: string
  inicioMinutos: number
  horaInicio: string
  horaFin: string
  equipoNombre: string
  lugar: string | null
  pabellonId: string | null
  /**
   * Bugfix #730: solo en un partido de local sin cancha propia (sincronizado,
   * feature #634), el `lugar` que trae el proveedor — para que el KPI
   * "Pabellones utilizados hoy" cuente también ese pabellón. `null` en un
   * visitante (se juega en el pabellón del rival y no cuenta) o con cancha
   * propia (cuenta por `pabellonId`).
   */
  lugarLocal?: string | null
  tipo: AgendaHoyTipo
  detalle: string
  /**
   * Solo en las entradas de partido (issue #615): los mismos datos que
   * `obtenerCalendarioPartidosDeportista`, para que `BloqueHoyEnElClub`
   * muestre el resultado si está finalizado y abra el detalle de partido de
   * Deportista (`DetallePartidoJugadoModal`/`DetalleProximoPartidoModal`)
   * tal cual.
   */
  partido?: PartidoCalendarioDeportista
  /**
   * Solo en las entradas de partido (issue #620): el partido es de origen
   * sincronizado y su competición es de un proveedor activo con
   * sincronización real (no `manual`) — condición necesaria para que
   * `BloqueHoyEnElClub` ofrezca actualizar su resultado. Que además no esté
   * finalizado/cancelado y ya haya empezado lo decide el propio bloque (y lo
   * vuelve a comprobar `actualizarResultadoPartidoAction`).
   */
  resultadoSincronizable?: boolean
}

type FilaHorario = {
  id: string
  hora_inicio: string
  duracion_minutos: number | null
  vigente_desde: string
  vigente_hasta: string | null
  fusionado_con_id: string | null
  compartido_con_id: string | null
  equipo_nombre: string
  cancha_nombre: string | null
  pabellon_id: string | null
  pabellon_nombre: string | null
}

type FilaOcurrenciaCancelada = { horario_planificado_id: string }

type FilaSesionMaterializada = { estado: string; horario_planificado_id: string }

type FilaPuntual = {
  id: string
  estado: string
  fecha_hora: string
  duracion_minutos: number | null
  equipo_nombre: string
  cancha_nombre: string | null
  pabellon_id: string | null
  pabellon_nombre: string | null
}

type FilaPartido = {
  id: string
  rival: string
  estado: string
  es_local: boolean
  lugar: string | null
  fecha_hora: string
  duracion_minutos: number | null
  equipo_nombre: string
  cancha_nombre: string | null
  pabellon_id: string | null
  pabellon_nombre: string | null
  resultado_sincronizable: boolean
  derbi_clave: string | null
}

/**
 * Agenda del día actual para el bloque "Hoy en el club" del Resumen de
 * Administración (issue #380, épica #377) — mismo criterio de construcción
 * que `app/admin/cuadrante/page.tsx` (horarios_planificados + eventos/
 * sesiones materializadas + cancelaciones + puntuales + partidos) pero
 * acotado a hoy y sin merge de canchas fusionadas ni filtros: es un
 * resumen, no sustituye al Cuadrante (ver criterios de aceptación de la
 * issue). Solo admin puede llamarla — mismo chequeo `es_admin()` en SQL.
 *
 * `pabellonId` (issue #385) se añadió para que el Resumen derive el KPI
 * "Pabellones utilizados hoy" contando distintos a partir de esta misma
 * agenda ya construida, en vez de duplicar esta consulta. Bugfix #730: y
 * `lugarLocal`, el pabellón (texto del proveedor) de un partido local sin
 * cancha propia — ver `calcularKpisAgendaHoy`.
 *
 * Issue #615: cada entrada de partido lleva además `partido` (datos de
 * `obtenerPartidosCalendarioPorIds`, la misma consulta que el calendario de
 * Deportista) para el resultado y el detalle del partido en el bloque.
 * Issue #620: y `resultadoSincronizable`, para ofrecer actualizar su
 * resultado desde el bloque.
 */
export async function obtenerAgendaHoy(usuarioId?: string): Promise<{ entradas: AgendaHoyEntrada[]; error: string | null }> {
  if (!usuarioId) {
    return { entradas: [], error: null }
  }

  const zona = await obtenerZonaClub()
  const { fechaISO: hoy, diaSemana } = fechaHoyEnZonaClub(zona)
  const inicioDia = construirFechaHora(zona, hoy, '00:00')
  const finDia = construirFechaHora(zona, sumarDias(hoy, 1), '00:00')

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) {
      return { horarios: [] as FilaHorario[], ocurrenciasCanceladas: [] as FilaOcurrenciaCancelada[], sesionesMaterializadas: [] as FilaSesionMaterializada[], puntuales: [] as FilaPuntual[], partidos: [] as FilaPartido[], detallesPartidos: [] as PartidoCalendarioDeportista[], error: { message: 'Solo un administrador puede ver esto' } }
    }

    const { rows: horarios } = await client.query<FilaHorario>(
      `select
         h.id, h.hora_inicio, h.duracion_minutos, h.vigente_desde, h.vigente_hasta, h.fusionado_con_id, h.compartido_con_id,
         eq.nombre as equipo_nombre,
         ca.nombre as cancha_nombre, pa.id as pabellon_id, pa.nombre as pabellon_nombre
       from horarios_planificados h
       join equipos eq on eq.id = h.equipo_id
       left join canchas ca on ca.id = h.cancha_id
       left join pabellones pa on pa.id = ca.pabellon_id
       where h.dia_semana = $1`,
      [diaSemana]
    )

    const horarioIds = horarios.map((h) => h.id)

    const { rows: ocurrenciasCanceladas } = horarioIds.length > 0
      ? await client.query<FilaOcurrenciaCancelada>(
          'select horario_planificado_id from horarios_ocurrencias_canceladas where horario_planificado_id = any($1::uuid[]) and fecha = $2',
          [horarioIds, hoy]
        )
      : { rows: [] as FilaOcurrenciaCancelada[] }

    const { rows: sesionesMaterializadas } = horarioIds.length > 0
      ? await client.query<FilaSesionMaterializada>(
          `select s.estado, e.horario_planificado_id
           from sesiones s
           join eventos e on e.id = s.evento_id
           where e.horario_planificado_id = any($1::uuid[]) and e.fecha_hora >= $2 and e.fecha_hora < $3`,
          [horarioIds, inicioDia, finDia]
        )
      : { rows: [] as FilaSesionMaterializada[] }

    const { rows: puntuales } = await client.query<FilaPuntual>(
      `select
         s.id, s.estado, e.fecha_hora, e.duracion_minutos,
         eq.nombre as equipo_nombre,
         ca.nombre as cancha_nombre, pa.id as pabellon_id, pa.nombre as pabellon_nombre
       from sesiones s
       join eventos e on e.id = s.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
       where e.horario_planificado_id is null and e.fecha_hora >= $1 and e.fecha_hora < $2`,
      [inicioDia, finDia]
    )

    const { rows: partidosCargados } = await client.query<FilaPartido>(
      `select
         p.id, p.rival, p.estado, p.es_local, p.lugar, e.fecha_hora, e.duracion_minutos,
         eq.nombre as equipo_nombre,
         ca.nombre as cancha_nombre, pa.id as pabellon_id, pa.nombre as pabellon_nombre,
         coalesce(p.origen = 'sincronizado' and pc.activo and pc.adaptador <> 'manual' and ${sqlCompeticionVigente('c')}, false) as resultado_sincronizable,
         ${SQL_DERBI_CLAVE}
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join competiciones c on c.id = p.competicion_id
       left join proveedores_competicion pc on pc.id = c.proveedor_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
       where e.fecha_hora >= $1 and e.fecha_hora < $2
         and not p.fecha_por_confirmar`,
      [inicioDia, finDia]
    )

    // Feature #833/#1089: un derbi entre dos equipos del club (liga, federado o ADS), una sola vez.
    const derbis = await derbisDeLasClaves(client, partidosCargados.map((p) => p.derbi_clave))
    const partidos = sinDerbisRepetidos(partidosCargados, (p) => (p.derbi_clave && derbis.has(p.derbi_clave) ? p.derbi_clave : null))
    const detallesPartidos = await obtenerPartidosCalendarioPorIds(
      client,
      partidos.map((p) => p.id),
      usuarioId
    )

    return { horarios, ocurrenciasCanceladas, sesionesMaterializadas, puntuales, partidos, detallesPartidos, error: null as { message: string } | null }
  }, usuarioId)

  if (datos.error) {
    return { entradas: [], error: datos.error.message }
  }

  const horariosCanceladosPorOcurrencia = new Set((datos.ocurrenciasCanceladas ?? []).map((o) => o.horario_planificado_id))
  const estadoSesionPorHorario = new Map((datos.sesionesMaterializadas ?? []).map((s) => [s.horario_planificado_id, s.estado]))

  const lugar = (pabellonNombre: string | null, canchaNombre: string | null) =>
    [pabellonNombre, canchaNombre].filter(Boolean).join(' · ') || null

  const horariosVigentes = (datos.horarios ?? [])
    .filter((h) => h.vigente_desde <= hoy && (!h.vigente_hasta || h.vigente_hasta >= hoy))
  const estaCancelado = (horarioId: string) => {
    const estadoSesion = estadoSesionPorHorario.get(horarioId)
    return estadoSesion ? estadoSesion === 'cancelada' : horariosCanceladosPorOcurrencia.has(horarioId)
  }
  // Feature #827: un entrenamiento compartido por dos equipos se presenta
  // como una única entrada «ADULTOS 1 + ADULTOS 2», salvo que solo uno de
  // los dos lo haya cancelado (entonces cada uno va por su lado).
  const parejaCompartida = (h: FilaHorario) => {
    if (!h.compartido_con_id) return null
    const pareja = horariosVigentes.find((otro) => otro.id === h.compartido_con_id)
    return pareja && estaCancelado(pareja.id) === estaCancelado(h.id) ? pareja : null
  }

  const entradasRecurrentes: AgendaHoyEntrada[] = horariosVigentes
    // Un par fusionado (issue #261) se presenta como una única entrada.
    .filter((h) => !h.fusionado_con_id || h.id < h.fusionado_con_id)
    .filter((h) => !parejaCompartida(h) || h.id < h.compartido_con_id!)
    .map((h) => {
      const inicio = h.hora_inicio.slice(0, 5)
      const duracionMin = h.duracion_minutos ?? DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS
      const fin = minutosAHora(aMinutos(inicio) + duracionMin)
      const cancelada = estaCancelado(h.id)
      const pareja = parejaCompartida(h)

      return {
        id: `horario-${h.id}`,
        inicioMinutos: aMinutos(inicio),
        horaInicio: inicio,
        horaFin: fin,
        equipoNombre: pareja ? `${h.equipo_nombre} + ${pareja.equipo_nombre}` : h.equipo_nombre,
        lugar: lugar(h.pabellon_nombre, h.cancha_nombre),
        pabellonId: h.pabellon_id ?? null,
        tipo: (cancelada ? 'cancelado' : 'entrenamiento') as AgendaHoyTipo,
        detalle: cancelada ? 'Entrenamiento cancelado' : 'Entrenamiento',
      }
    })

  const entradasPuntuales: AgendaHoyEntrada[] = (datos.puntuales ?? []).map((s) => {
    const inicio = horaEnZona(s.fecha_hora, zona)
    const duracionMin = s.duracion_minutos ?? DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS
    const fin = minutosAHora(aMinutos(inicio) + duracionMin)
    const cancelada = s.estado === 'cancelada'

    return {
      id: `puntual-${s.id}`,
      inicioMinutos: aMinutos(inicio),
      horaInicio: inicio,
      horaFin: fin,
      equipoNombre: s.equipo_nombre,
      lugar: lugar(s.pabellon_nombre, s.cancha_nombre),
      pabellonId: s.pabellon_id ?? null,
      tipo: (cancelada ? 'cancelado' : 'entrenamiento') as AgendaHoyTipo,
      detalle: cancelada ? 'Entrenamiento cancelado' : 'Entrenamiento',
    }
  })

  const detallePorPartido = new Map(datos.detallesPartidos.map((d) => [d.id, d]))

  const entradasPartidos: AgendaHoyEntrada[] = (datos.partidos ?? []).map((p) => {
    const detallePartido = detallePorPartido.get(p.id)
    const inicio = horaEnZona(p.fecha_hora, zona)
    const duracionMin = p.duracion_minutos ?? DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS
    const fin = minutosAHora(aMinutos(inicio) + duracionMin)
    const cancelado = p.estado === 'cancelado'

    return {
      id: `partido-${p.id}`,
      inicioMinutos: aMinutos(inicio),
      horaInicio: inicio,
      horaFin: fin,
      // Feature #799: con la posición de cada equipo al comenzar el partido.
      equipoNombre: nombreConPosicion(p.equipo_nombre, detallePartido?.posicionPropia),
      // Feature #634: "Local · …" y también el lugar de un visitante.
      lugar: textoLugarPartido({ esLocal: p.es_local, pabellonNombre: p.pabellon_nombre, canchaNombre: p.cancha_nombre, lugar: p.lugar }),
      // Bugfix #730: un visitante no ocupa pabellón del club.
      pabellonId: p.es_local ? (p.pabellon_id ?? null) : null,
      lugarLocal: p.es_local && !p.pabellon_id ? p.lugar?.trim() || null : null,
      tipo: (cancelado ? 'cancelado' : 'partido') as AgendaHoyTipo,
      detalle: cancelado ? 'Partido cancelado' : esEquipoDescanso(p.rival) ? TEXTO_DESCANSA_JORNADA : `Partido vs ${nombreConPosicion(p.rival, detallePartido?.posicionRival)}`,
      partido: detallePartido,
      resultadoSincronizable: p.resultado_sincronizable,
    }
  })

  const entradas = [...entradasRecurrentes, ...entradasPuntuales, ...entradasPartidos].sort((a, b) => a.inicioMinutos - b.inicioMinutos)

  return { entradas, error: null }
}

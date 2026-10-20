import type { PoolClient } from 'pg'
import { construirFechaHora, fechaHoyEnZonaClub, sumarDias } from '@/lib/zonaHoraria'
import { rolEntrenadorEquipo } from '@/lib/rolEntrenador'
import { canchaConPareja } from '@/lib/comparticionHorarios'

/**
 * Techdebt #412 (auditoría #402, Fase 2): motor de datos compartido por las
 * 3 pantallas que arman "la semana con overlay de estado real" —
 * `app/admin/cuadrante`, `app/entrenador/cuadrante` y
 * `lib/calendario/obtenerSemanaEntrenamientos.ts` (deportista/familia) —, hasta
 * ahora tres implementaciones paralelas del mismo algoritmo. Lo que NO se
 * unifica aquí a propósito, porque diverge de verdad entre pantallas y no es
 * duplicación: el origen de los entrenamientos puntuales (admin lee
 * `sesiones`/`eventos` a mano con incidencias/balones perdidos; entrenador y
 * deportista/familia usan la RPC `cuadrante_entrenamientos_puntuales`), los
 * partidos (solo admin/entrenador), los filtros de pabellón/cancha/entrenador
 * (solo admin/entrenador), el hueco-libre y el objetivo de pareja fusionada
 * para las acciones de cancelar/deshacer (solo entrenador), y el montaje de
 * `TrainingCard`/`StatusBadge` (cada Server Component monta el suyo).
 */

/**
 * Techdebt #697: tipos de fila de las consultas del motor. `date`,
 * `timestamptz` y `time` llegan como texto (`lib/db/pool.ts` no los
 * convierte), así que se tipan como `string`, tal como llegan.
 */

/** Fila de `horarios_planificados` con su equipo y su cancha/pabellón, aplanada. */
type FilaHorarioPlanificado = {
  id: string
  dia_semana: number
  hora_inicio: string
  duracion_minutos: number
  vigente_desde: string
  vigente_hasta: string | null
  entrenador_habitual_id: string | null
  fusionado_con_id: string | null
  compartido_con_equipo: string | null
  equipo_id: string
  equipo_nombre: string
  equipo_tipo_liga: string | null
  equipo_categoria: string | null
  equipo_temporada_id: string
  equipo_entrenador_principal_id: string | null
  equipo_entrenador_secundario_id: string | null
  // left join: nulos si no hubiera cancha/pabellón.
  cancha_id: string | null
  cancha_nombre: string | null
  pabellon_id: string | null
  pabellon_nombre: string | null
  pabellon_direccion: string | null
}

/** Horario recurrente con su equipo y su cancha/pabellón embebidos. */
export type HorarioSemana = {
  id: string
  dia_semana: number
  hora_inicio: string
  duracion_minutos: number
  vigente_desde: string
  vigente_hasta: string | null
  entrenador_habitual_id: string | null
  fusionado_con_id: string | null
  /** Feature #827: equipo con el que comparte este entrenamiento (misma cancha y franja). */
  compartido_con_equipo?: string | null
  equipos: {
    id: string
    nombre: string
    tipo_liga: string | null
    categoria: string | null
    temporada_id: string
    entrenador_principal_id: string | null
    entrenador_secundario_id: string | null
  }
  canchas: {
    id: string | null
    nombre: string | null
    pabellones: { id: string | null; nombre: string | null; direccion: string | null }
  }
}

/** Fila de `horarios_ocurrencias_canceladas`. */
export type OcurrenciaCancelada = {
  horario_planificado_id: string
  fecha: string
  motivo: string
}

/** Sesión ya materializada de un horario recurrente, con su evento. */
export type SesionMaterializada = {
  id: string
  evento_id: string
  estado: string
  motivo_cancelacion: string | null
  horario_planificado_id: string
  fecha_hora: string
  entrenador_real_id: string | null
  duracion_minutos: number | null
}

/**
 * Fila de la RPC `cuadrante_entrenamientos_puntuales()`, que usan
 * `app/entrenador/cuadrante` y `obtenerSemanaEntrenamientos`. Sus joins son
 * internos: equipo, cancha y pabellón no llegan nulos.
 */
export type FilaPuntualCuadrante = {
  id: string
  fecha_hora: string
  estado: string
  motivo_cancelacion: string | null
  equipo_nombre: string
  equipo_tipo_liga: string | null
  equipo_categoria: string | null
  equipo_entrenador_principal_id: string | null
  equipo_entrenador_secundario_id: string | null
  entrenador_principal_nombre: string | null
  entrenador_real_id: string | null
  pabellon_id: string
  pabellon_nombre: string
  cancha_id: string
  cancha_nombre: string
  duracion_minutos: number | null
  equipo_id: string
}

/**
 * Fila de la consulta de partidos de la semana de los cuadrantes de Admin y
 * Entrenador (la misma en las dos pantallas), con su equipo y su
 * cancha/pabellón.
 */
export type FilaPartidoCuadrante = {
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
  equipo_id: string
  equipo_nombre: string
  equipo_tipo_liga: string | null
  equipo_categoria: string | null
  // left join: nulos sin cancha (p. ej. partido de visitante).
  cancha_id: string | null
  cancha_nombre: string | null
  pabellon_id: string | null
  pabellon_nombre: string | null
  /** Feature #841: canchas que ocupa el partido (`canchas_ocupadas_evento()`); vacío si no ocupa ninguna. */
  canchas_ocupadas: string[]
}

/** Cancha embebida en las entradas puntuales y de partido de los cuadrantes. */
export type CanchaCuadrante = {
  id: string | null
  nombre: string | null
  pabellones: { id: string | null; nombre: string | null }
  /** Feature #841: solo en los partidos — todas las canchas que ocupa (el pabellón entero, varias o una). */
  ocupadas?: string[]
}

/** El filtro por cancha de los cuadrantes: un partido se muestra si ocupa esa cancha, aunque ocupe otras. */
export function ocupaCancha(cancha: CanchaCuadrante | null | undefined, canchaId: string): boolean {
  return cancha?.ocupadas ? cancha.ocupadas.includes(canchaId) : cancha?.id === canchaId
}

export const NOMBRES_DIA_CORTO = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

export function aMinutos(horaHHMM: string): number {
  const [h, m] = horaHHMM.split(':').map(Number)
  return h * 60 + m
}

export function minutosAHora(totalMinutos: number): string {
  const minutosEnDia = ((totalMinutos % 1440) + 1440) % 1440
  const horas = Math.floor(minutosEnDia / 60)
  const minutos = minutosEnDia % 60
  return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`
}

export function lunesDeLaSemana(fechaISO: string): string {
  const d = new Date(`${fechaISO}T12:00:00`)
  const diasDesdeElLunes = (d.getDay() + 6) % 7 // getDay(): 0=domingo
  return sumarDias(fechaISO, -diasDesdeElLunes)
}

/**
 * Horarios recurrentes de la semana (con equipo/cancha/pabellón embebidos) y
 * el estado real superpuesto desde `horarios_ocurrencias_canceladas` /
 * `sesiones`+`eventos` cuando ya hay sesión materializada — las sesiones
 * solo se generan para HOY y cuando el entrenador visita su Inicio
 * (`lib/generarSesiones.ts`), así que los días futuros nunca tienen fila
 * propia todavía.
 *
 * `equipoIds`: `null`/`undefined` = todos los equipos (admin, entrenador);
 * un array = solo esos equipos (deportista/familia, issue #328).
 *
 * `filtrarVisibilidadEntrenador`: replica a mano las 2 policies de SELECT de
 * `sesiones` (ver `app/entrenador/sesion/[id]/page.tsx`) — un entrenador
 * cualquiera solo ve, de las sesiones ya materializadas, las suyas
 * (asignado/real) o las de un equipo donde es segundo. Solo lo necesita
 * `app/entrenador/cuadrante`; admin ya tiene acceso completo y deportista/familia
 * no tiene acciones que proteger.
 */
export async function obtenerHorariosYEstadoReal(
  client: PoolClient,
  opciones: {
    equipoIds?: string[] | null
    inicioSemana: string
    finSemana: string
    usuarioId?: string
    filtrarVisibilidadEntrenador?: boolean
    /** Zona del club: los límites de la semana para las sesiones materializadas. */
    zona: string
  }
): Promise<{
  horarios: HorarioSemana[]
  ocurrenciasCanceladas: OcurrenciaCancelada[]
  sesionesMaterializadas: SesionMaterializada[]
}> {
  const { equipoIds, inicioSemana, finSemana, usuarioId, filtrarVisibilidadEntrenador, zona } = opciones

  const { rows: horariosRows } = await client.query<FilaHorarioPlanificado>(
    `select
       h.id, h.dia_semana, h.hora_inicio, h.duracion_minutos, h.vigente_desde, h.vigente_hasta, h.entrenador_habitual_id, h.fusionado_con_id,
       eqc.nombre as compartido_con_equipo,
       eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga, eq.categoria as equipo_categoria, eq.temporada_id as equipo_temporada_id,
       eq.entrenador_principal_id as equipo_entrenador_principal_id, eq.entrenador_secundario_id as equipo_entrenador_secundario_id,
       ca.id as cancha_id, ca.nombre as cancha_nombre, pa.id as pabellon_id, pa.nombre as pabellon_nombre, pa.direccion as pabellon_direccion
     from horarios_planificados h
     join equipos eq on eq.id = h.equipo_id
     left join canchas ca on ca.id = h.cancha_id
     left join pabellones pa on pa.id = ca.pabellon_id
     left join horarios_planificados hc on hc.id = h.compartido_con_id
     left join equipos eqc on eqc.id = hc.equipo_id
     ${equipoIds ? 'where h.equipo_id = any($1::uuid[])' : ''}`,
    equipoIds ? [equipoIds] : []
  )
  const horarios: HorarioSemana[] = horariosRows.map((h) => ({
    id: h.id,
    dia_semana: h.dia_semana,
    hora_inicio: h.hora_inicio,
    duracion_minutos: h.duracion_minutos,
    vigente_desde: h.vigente_desde,
    vigente_hasta: h.vigente_hasta,
    entrenador_habitual_id: h.entrenador_habitual_id,
    fusionado_con_id: h.fusionado_con_id,
    compartido_con_equipo: h.compartido_con_equipo,
    equipos: {
      id: h.equipo_id, nombre: h.equipo_nombre, tipo_liga: h.equipo_tipo_liga, categoria: h.equipo_categoria, temporada_id: h.equipo_temporada_id,
      entrenador_principal_id: h.equipo_entrenador_principal_id, entrenador_secundario_id: h.equipo_entrenador_secundario_id,
    },
    canchas: { id: h.cancha_id, nombre: h.cancha_nombre, pabellones: { id: h.pabellon_id, nombre: h.pabellon_nombre, direccion: h.pabellon_direccion } },
  }))

  const horarioIds = horarios.map((h) => h.id)

  const { rows: ocurrenciasCanceladas } = horarioIds.length > 0
    ? await client.query<OcurrenciaCancelada>(
        'select horario_planificado_id, fecha, motivo from horarios_ocurrencias_canceladas where horario_planificado_id = any($1::uuid[]) and fecha >= $2 and fecha <= $3',
        [horarioIds, inicioSemana, finSemana]
      )
    : { rows: [] as OcurrenciaCancelada[] }

  const clausulaVisibilidad = filtrarVisibilidadEntrenador
    ? `and (
         s.entrenador_asignado_id = $4 or s.entrenador_real_id = $4 or es_admin()
         or exists (select 1 from equipos where id = e.equipo_id and entrenador_secundario_id = $4)
       )`
    : ''
  const paramsSesiones = filtrarVisibilidadEntrenador
    ? [horarioIds, construirFechaHora(zona, inicioSemana, '00:00'), construirFechaHora(zona, sumarDias(finSemana, 1), '00:00'), usuarioId]
    : [horarioIds, construirFechaHora(zona, inicioSemana, '00:00'), construirFechaHora(zona, sumarDias(finSemana, 1), '00:00')]
  const { rows: sesionesMaterializadas } = horarioIds.length > 0
    ? await client.query<SesionMaterializada>(
        `select s.id, s.evento_id, s.estado, e.motivo_cancelacion, e.horario_planificado_id, e.fecha_hora, s.entrenador_real_id, e.duracion_minutos
         from sesiones s
         join eventos e on e.id = s.evento_id
         where e.horario_planificado_id = any($1::uuid[])
           and e.fecha_hora >= $2 and e.fecha_hora < $3
           ${clausulaVisibilidad}`,
        paramsSesiones
      )
    : { rows: [] as SesionMaterializada[] }

  return { horarios, ocurrenciasCanceladas, sesionesMaterializadas }
}

/** Solo admin/entrenador la necesitan, para el desplegable de filtros. */
export async function obtenerPabellonesConCanchas(client: PoolClient) {
  const { rows: pabellonesRows } = await client.query<{ id: string; nombre: string }>(
    'select id, nombre from pabellones order by nombre'
  )
  const { rows: canchasSimples } = await client.query<{ id: string; nombre: string; pabellon_id: string }>(
    'select id, nombre, pabellon_id from canchas'
  )
  return pabellonesRows.map((p) => ({
    ...p,
    canchas: canchasSimples.filter((c) => c.pabellon_id === p.id).map((c) => ({ id: c.id, nombre: c.nombre })),
  }))
}

/**
 * El nombre de cada entrenador implicado no se puede pedir con un join
 * embebido a "usuarios" desde la sesión de un entrenador cualquiera: la
 * policy de SELECT de esa tabla solo deja ver la fila propia (o todas si es
 * admin). `nombres_usuarios()` (SECURITY DEFINER) expone solo id+nombre, sin
 * ese límite, igual que ya hace `entrenadores_activos()` para los selectores
 * de reasignación.
 */
export async function mapaNombresEntrenadores(
  client: PoolClient,
  ids: (string | null | undefined)[]
): Promise<Map<string, string>> {
  const idsUnicos = [...new Set(ids.filter(Boolean))] as string[]
  const { rows } = idsUnicos.length > 0
    ? await client.query<{ id: string; nombre: string }>('select * from nombres_usuarios($1::uuid[])', [idsUnicos])
    : { rows: [] as { id: string; nombre: string }[] }
  return new Map(rows.map((p) => [p.id, p.nombre]))
}

/**
 * Sesiones materializadas indexadas por ocurrencia (`${horarioId}_${fecha}`),
 * la clave que consulta `entradasRecurrentesDelDia()`. `fecha_hora` llega
 * como texto en UTC (lib/db/pool.ts no parsea TIMESTAMPTZ): el día se toma
 * en la zona del club, no con slice(0, 10), o una sesión de 00:00-02:00 no se
 * emparejaría con su ocurrencia (issue #700, mismo hallazgo que la #454).
 */
export function mapaSesionesPorOcurrencia(
  sesionesMaterializadas: SesionMaterializada[],
  zona: string
): Map<string, SesionMaterializada> {
  return new Map(
    sesionesMaterializadas.map((s) => [
      `${s.horario_planificado_id}_${fechaHoyEnZonaClub(zona, new Date(s.fecha_hora)).fechaISO}`,
      s,
    ] as const)
  )
}

/**
 * Entradas de horarios recurrentes de un día concreto: filtra por
 * `dia_semana`/vigencia, colapsa un par fusionado (issue #261) en una única
 * entrada, y resuelve estado/entrenador real superpuesto.
 *
 * `paraAcciones` añade los campos que solo necesitan las pantallas con
 * acciones de cancelar/deshacer (`app/entrenador/cuadrante`): hueco libre,
 * el objetivo de la pareja fusionada, y los datos para el email de
 * hueco liberado/ocupado (issue #99). Sin él, se devuelve el subconjunto de
 * solo lectura que usan admin y deportista/familia.
 */
type ContextoEntradasRecurrentes = {
  sesionesPorOcurrencia: Map<string, SesionMaterializada>
  motivoOcurrenciaPorClave: Map<string, string>
  nombrePorEntrenadorId: Map<string, string>
  huecoLibrePorSesion?: Map<string, boolean>
  huecoLibrePorOcurrencia?: Map<string, boolean>
  paraAcciones?: boolean
  /** Zona del club; solo la usa `paraAcciones` (`fechaHoraISO`). */
  zona?: string
}

/** Entrada de solo lectura (admin, deportista/familia). */
export type EntradaRecurrente = {
  id: string
  hora: string
  inicioMinutos: number
  finMinutos: number
  duracionMin: number
  tipo: 'recurrente'
  equipo: HorarioSemana['equipos']
  entrenadorId: string | null
  entrenadorNombre: string | null
  entrenadorRol: ReturnType<typeof rolEntrenadorEquipo>
  cancha: HorarioSemana['canchas']
  canchaNombre: string | null
  cancelada: boolean
  motivoCancelacion: string | null
  eventoId: string | null
  horarioPlanificadoId: string
}

/** Entrada con los campos extra de `paraAcciones` (entrenador). */
export type EntradaRecurrenteConAcciones = EntradaRecurrente & {
  huecoLibre: boolean | undefined
  sesionId: string | null
  estadoSesion: string | null
  horarioId: string
  fecha: string
  duracionMinutosEmail: number
  fechaHoraISO: string
  objetivoPareja: { modo: 'sesion'; sesionId: string } | { modo: 'ocurrencia'; horarioId: string; fecha: string } | null
}

export function entradasRecurrentesDelDia(
  fecha: string,
  horarios: HorarioSemana[],
  contexto: ContextoEntradasRecurrentes & { paraAcciones: true; zona: string }
): EntradaRecurrenteConAcciones[]
export function entradasRecurrentesDelDia(
  fecha: string,
  horarios: HorarioSemana[],
  contexto: ContextoEntradasRecurrentes
): EntradaRecurrente[]
export function entradasRecurrentesDelDia(
  fecha: string,
  horarios: HorarioSemana[],
  contexto: ContextoEntradasRecurrentes
): (EntradaRecurrente | EntradaRecurrenteConAcciones)[] {
  const { sesionesPorOcurrencia, motivoOcurrenciaPorClave, nombrePorEntrenadorId, huecoLibrePorSesion, huecoLibrePorOcurrencia, paraAcciones, zona } = contexto
  const diaSemanaNum = new Date(`${fecha}T12:00:00`).getDay()

  return horarios
    .filter((h) => h.dia_semana === diaSemanaNum)
    .filter((h) => h.vigente_desde <= fecha && (!h.vigente_hasta || h.vigente_hasta >= fecha))
    // Issue #261: un par fusionado se presenta como una única entrada — el
    // horario con el id "menor" hace de principal.
    .filter((h) => !h.fusionado_con_id || h.id < h.fusionado_con_id)
    .map((h): EntradaRecurrente | EntradaRecurrenteConAcciones => {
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
        : motivoOcurrenciaPorClave.get(clave) ?? null
      const equipoParaRol = {
        entrenador_principal_id: h.equipos?.entrenador_principal_id ?? null,
        entrenador_secundario_id: h.equipos?.entrenador_secundario_id ?? null,
      }
      // El entrenador a mostrar es el de la sesión ya materializada
      // (entrenador_real_id, "quien la lleva de hecho") si existe, o si no
      // el entrenador habitual vigente del horario — nunca el principal del
      // equipo a secas (issue #71).
      const entrenadorId = sesionMaterializada
        ? sesionMaterializada.entrenador_real_id ?? null
        : h.entrenador_habitual_id ?? null
      const parejaHorario = h.fusionado_con_id
        ? horarios.find((otro) => otro.id === h.fusionado_con_id)
        : null
      // Feature #827: un entrenamiento compartido con otro equipo no se
      // agrupa (cada equipo tiene su sesión, entrenador y cancelación): se
      // indica junto a la cancha, «Cancha 1 · con ADULTOS 2».
      const canchaNombre = canchaConPareja(
        parejaHorario
          ? `${h.canchas?.nombre ?? ''} + ${parejaHorario.canchas?.nombre ?? ''}`
          : h.canchas?.nombre ?? null,
        h.compartido_con_equipo ?? null
      )

      const base: EntradaRecurrente = {
        id: h.id,
        hora: `${inicio}–${fin}`,
        inicioMinutos: aMinutos(inicio),
        finMinutos: aMinutos(inicio) + duracionMin,
        duracionMin,
        tipo: 'recurrente',
        equipo: h.equipos,
        entrenadorId,
        entrenadorNombre: entrenadorId ? nombrePorEntrenadorId.get(entrenadorId) ?? null : null,
        entrenadorRol: rolEntrenadorEquipo(entrenadorId, equipoParaRol),
        cancha: h.canchas,
        canchaNombre,
        cancelada,
        motivoCancelacion,
        // eventoId solo existe si la ocurrencia ya se materializó (issue
        // #458): un horario recurrente futuro no tiene fila en `eventos`
        // hasta que el entrenador visita su Inicio ese mismo día.
        eventoId: sesionMaterializada?.evento_id ?? null,
        // Issue #540: id del horario_planificado de esta ocurrencia (a
        // diferencia de `horarioId` de más abajo, disponible siempre, no
        // solo en modo `paraAcciones`) — permite a deportista/familia
        // materializar bajo demanda una ocurrencia sin eventoId todavía al
        // confirmar asistencia.
        horarioPlanificadoId: h.id,
      }

      if (!paraAcciones) return base

      const huecoLibre = !cancelada
        ? undefined
        : sesionMaterializada
        ? huecoLibrePorSesion?.get(sesionMaterializada.id)
        : huecoLibrePorOcurrencia?.get(clave)
      // Para el email de hueco liberado/ocupado (issue #99), la duración
      // debe reflejar eventos.duracion_minutos cuando ya hay sesión
      // materializada (puede diferir de la del horario si esta se editó
      // después), y horarios_planificados.duracion_minutos si aún no la hay.
      const duracionMinutosEmail = sesionMaterializada
        ? sesionMaterializada.duracion_minutos ?? duracionMin
        : duracionMin
      // Issue #261: el objetivo de cancelar/deshacer de la pareja, para que
      // las acciones actúen sobre las dos pistas del entrenamiento fusionado
      // a la vez (misma sesión, por debajo dos filas reales).
      let objetivoPareja: { modo: 'sesion'; sesionId: string } | { modo: 'ocurrencia'; horarioId: string; fecha: string } | null = null
      if (parejaHorario) {
        const clavePareja = `${parejaHorario.id}_${fecha}`
        const sesionParejaMaterializada = sesionesPorOcurrencia.get(clavePareja)
        objetivoPareja = sesionParejaMaterializada
          ? { modo: 'sesion', sesionId: sesionParejaMaterializada.id }
          : { modo: 'ocurrencia', horarioId: parejaHorario.id, fecha }
      }

      return {
        ...base,
        huecoLibre,
        sesionId: sesionMaterializada?.id ?? null,
        estadoSesion: sesionMaterializada?.estado ?? null,
        horarioId: h.id,
        fecha,
        duracionMinutosEmail,
        fechaHoraISO: construirFechaHora(zona!, fecha, inicio),
        objetivoPareja,
      }
    })
}

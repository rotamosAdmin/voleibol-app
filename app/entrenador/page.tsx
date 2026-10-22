import { redirect } from 'next/navigation'
import Link from 'next/link'
import { CalendarDays } from 'lucide-react'
import { type PartidoHoyEntrenador } from '@/lib/entrenador/obtenerEventosHoyEntrenador'
import { obtenerDashboardEntrenador } from '@/lib/entrenador/obtenerDashboardEntrenador'
import { obtenerComunicadosVigentesEntrenador, obtenerEquiposEntrenador } from '@/lib/entrenador/gestionarMensajeEquipo'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { conLecturasAgrupadas, conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerNombreTemporadaActiva } from '@/lib/temporadaActiva'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { etiquetaMotivoCancelacion } from '@/lib/motivosCancelacion'
import { coloresTipoLiga } from '@/lib/clasificacionEquipos'
import { ETIQUETA_ESTADO_PARTIDO, TONO_ESTADO_PARTIDO } from '@/lib/estadosPartido'
import PageHeader from '@/components/ui/PageHeader'
import StatusBadge from '@/components/ui/StatusBadge'
import BloqueHoyEntrenador, { type EntradaHoyEntrenador } from '@/components/entrenador/BloqueHoyEntrenador'
import MensajeEntrenadorEditable from '@/components/entrenador/MensajeEntrenadorEditable'
import BloqueOperacionesAvisos from '@/components/entrenador/BloqueOperacionesAvisos'
import BloqueEquiposEntrenador from '@/components/entrenador/BloqueEquiposEntrenador'
import ProximosPartidosEntrenador from '@/components/entrenador/ProximosPartidosEntrenador'
import UltimosResultadosEntrenador from '@/components/entrenador/UltimosResultadosEntrenador'
import MiSemanaEntrenador from '@/components/entrenador/MiSemanaEntrenador'
import AvisoCierresPendientes from '@/components/pabellones/AvisoCierresPendientes'
import { cierresPendientesDeUsuario } from '@/lib/pabellones/cierrePabellon'
import BotonDeshacerCancelacion from './BotonDeshacerCancelacion'
import BotonCancelarCuadrante from './cuadrante/BotonCancelarCuadrante'
import {
  cargarAsistenciaEventoEntrenador,
  cargarConvocatoriaPartido,
  cargarConvocablesOtrosEquipos,
  cargarDetalleEquipoEntrenador,
  cargarMiSemanaEntrenador,
  guardarConvocatoriaPartidoEntrenador,
} from './actions'
import { guardarMensajeMultiequipo } from './mensaje/actions'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { entrenamientoTerminado } from '@/lib/entrenamientoTerminado'
import { textoEnfrentamiento } from '@/lib/partidos/posicionEquipo'
import { canchaConPareja } from '@/lib/comparticionHorarios'
import { horaEnZona, fechaLargaDeDia } from '@/lib/formatoFecha'
import { obtenerZonaClub } from '@/lib/club'
import { exigirPermiso } from '@/lib/auth/permisos'

const BADGE_ESTADO: Record<string, { texto: string; tono: 'exito' | 'advertencia' | 'error' | 'neutral' }> = {
  pendiente: { texto: 'Pendiente', tono: 'advertencia' },
  en_curso: { texto: 'En curso', tono: 'exito' },
  finalizada: { texto: 'Finalizado', tono: 'neutral' },
  cancelada: { texto: 'Cancelado', tono: 'error' },
}

/**
 * Forma común de las sesiones propias (`asegurarSesionesDeHoy`) y de las de
 * "segundo entrenador" (`SesionComoSegundoEntrenador`), que comparten
 * `agruparFusionadas`/`tarjetaSesion`: los campos de asignación solo existen
 * en las propias, de ahí que sean opcionales.
 */
type SesionHoy = {
  id: string
  fecha_hora: string
  duracion_minutos: number | null
  estado: string
  motivo_cancelacion: string | null
  horario_planificado_id: string | null
  horario_fusionado_con_id: string | null
  /** Feature #827: equipo con el que comparte este entrenamiento. */
  horario_compartido_con_equipo?: string | null
  entrenador_asignado_id?: string | null
  entrenador_real_id?: string | null
  equipos: { nombre: string; tipo_liga: string | null; entrenador_principal_id?: string | null; entrenador_secundario_id?: string | null } | null
  canchas: { nombre: string | null; pabellones: { nombre: string | null } | null } | null
  entrenador_asignado?: { nombre: string | null } | null
  entrenador_real: { nombre: string | null } | null
  /** Issue #261: cancha de la sesión fusionada con esta, añadida por `agruparFusionadas`. */
  _canchaPareja?: string | null
}

/**
 * Dashboard del Entrenador (issue #525, épica #506) — monta en una sola
 * pantalla los bloques construidos en aislado en `components/entrenador/`
 * (#526-#533, #547), sobre el mockup `VentanaEntrenador_Desktop.png`
 * (`docs/mockups/Staff`). El sidebar del mockup llegó después, con la
 * issue #565 (app/entrenador/layout.tsx).
 *
 * Composición: columna izquierda (2/3) con Hoy y, debajo, la zona de
 * equipos (Mis equipos + Clasificación | Asistencia, con su filtro
 * compartido); columna derecha con Mensaje, Operaciones, Próximos partidos
 * y Últimos resultados; Mi semana a todo el ancho al final. Cada columna es
 * su propia caja (docs/pantallas/resumen.md). Las 3 columnas
 * arrancan en `xl` (desktop, ≥1280px), no en `lg`: con el sidebar (issue
 * #565) el ancho útil de un tablet de 1024px no da para ellas y por debajo
 * se apilan. El orden y las pantallas móviles del mockup son de la issue
 * #535.
 *
 * El bloque Hoy conserva toda la lógica que ya tenía esta página
 * (fusionadas, reasignaciones, cancelar/deshacer, `?todas=1` para ver los
 * finalizados y `?segundo=1` para sumar las sesiones como segundo
 * entrenador), ahora como enlaces al pie del bloque.
 */
export default async function PaginaEntrenador({
  searchParams,
}: {
  searchParams: Promise<{ todas?: string; segundo?: string }>
}) {
  await exigirPermiso('accederEntrenador')
  const sp = await searchParams
  const mostrarTodas = sp.todas === '1'
  const mostrarSegundo = sp.segundo === '1'

  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  // Issue #508: entrenamientos + partidos de hoy y sesiones "como segundo
  // entrenador" vienen del bundle del dashboard (`eventosHoy`). El
  // comunicado queda fuera de ese bundle (ver `obtenerDashboardEntrenador`).
  // Todas las lecturas en una sola transacción (techdebt #899).
  const [dashboard, equiposMensaje, comunicados, temporadaNombre, cierresPendientes] = await conLecturasAgrupadas(
    () =>
      Promise.all([
        obtenerDashboardEntrenador(usuarioId),
        obtenerEquiposEntrenador(usuarioId),
        obtenerComunicadosVigentesEntrenador(usuarioId),
        obtenerNombreTemporadaActiva(usuarioId),
        // Feature #450: checklists de cierre de pabellón que tiene pendientes.
        conTransaccion((client) => cierresPendientesDeUsuario(client, usuarioId), usuarioId),
      ]),
    usuarioId
  )
  const {
    sesiones,
    partidosHoy: partidosHoyRaw,
    sesionesComoSegundo: sesionesComoSegundoSinFiltrar,
    partidosComoSegundo: partidosComoSegundoSinFiltrar,
  } = dashboard.eventosHoy

  const visiblesPorDefecto = sesiones.filter((s) => s.estado !== 'finalizada')
  const hayFinalizadosOcultos = !mostrarTodas && sesiones.length > visiblesPorDefecto.length
  const listaAMostrar = mostrarTodas ? sesiones : visiblesPorDefecto

  const zona = await obtenerZonaClub()
  const { fechaISO } = fechaHoyEnZonaClub(zona)

  // Issue #347 (Fase 5 del análisis #239): los partidos de hoy del
  // entrenador se mezclan en la misma línea de tiempo que sus
  // entrenamientos — mismo criterio de ocultar "finalizado" por defecto que
  // ya aplica visiblesPorDefecto arriba.
  const partidosHoy = mostrarTodas ? partidosHoyRaw : partidosHoyRaw.filter((p) => p.estado !== 'finalizado')
  const hayOcultosHoy = hayFinalizadosOcultos || (!mostrarTodas && partidosHoyRaw.length > partidosHoy.length)
  const fechaCapitalizada = fechaLargaDeDia(fechaISO)

  const sesionesComoSegundo = mostrarTodas
    ? sesionesComoSegundoSinFiltrar
    : sesionesComoSegundoSinFiltrar.filter((s) => s.estado !== 'finalizada')
  const partidosComoSegundo = mostrarTodas
    ? partidosComoSegundoSinFiltrar
    : partidosComoSegundoSinFiltrar.filter((p) => p.estado !== 'finalizado')

  // Issue #261: dos sesiones de hoy cuyo horario está fusionado (issue #259)
  // se presentan como una única tarjeta — se elige como "principal" la de
  // id menor (regla estable, no depende del orden de la consulta) y se le
  // añade el nombre de la cancha de la pareja para mostrar "Pista 1 + Pista 2".
  function agruparFusionadas(lista: SesionHoy[]) {
    const resultado: SesionHoy[] = []
    for (const s of lista) {
      const parejaId = s.horario_fusionado_con_id
      const pareja = parejaId ? lista.find((o) => o.horario_planificado_id === parejaId) : null
      if (pareja && s.id > pareja.id) continue // la pareja (id menor) ya la representa
      resultado.push(pareja ? { ...s, _canchaPareja: pareja.canchas?.nombre ?? null } : s)
    }
    return resultado
  }

  function horaMadrid(fecha: Date) {
    return horaEnZona(fecha, zona)
  }

  function entradaSesion(sesion: SesionHoy, esComoSegundo = false): EntradaHoyEntrenador {
    const badge = BADGE_ESTADO[sesion.estado] ?? { texto: sesion.estado, tono: 'neutral' as const }
    const laHeCedido = !esComoSegundo && sesion.entrenador_asignado_id === usuarioId && sesion.entrenador_real_id !== usuarioId
    const laEstoyCubriendo = !esComoSegundo && sesion.entrenador_real_id === usuarioId && sesion.entrenador_asignado_id !== usuarioId

    // No es ni principal ni segundo del equipo según su ficha, pero la
    // sesión está a su nombre (por horario planificado asignado a un
    // tercero, un puntual creado para un equipo que no es suyo, o una
    // reasignación) — es un entrenador temporal para esta sesión.
    const esTemporal =
      !esComoSegundo &&
      sesion.equipos?.entrenador_principal_id !== usuarioId &&
      sesion.equipos?.entrenador_secundario_id !== usuarioId

    const nombreEntrenadorReal = esComoSegundo
      ? sesion.entrenador_real?.nombre ?? '—'
      : sesion.entrenador_real?.nombre ?? sesion.entrenador_asignado?.nombre ?? '—'

    const cancelada = sesion.estado === 'cancelada'
    const finalizada = sesion.estado === 'finalizada'

    const inicio = new Date(sesion.fecha_hora)
    const fin = new Date(inicio.getTime() + (sesion.duracion_minutos ?? 90) * 60000)
    // Bugfix #146: un entrenamiento terminado se queda como esté — ni
    // cancelar ni deshacer.
    const terminado = entrenamientoTerminado(sesion.fecha_hora, sesion.duracion_minutos)

    const canchaNombre = canchaConPareja(
      sesion._canchaPareja
        ? `${sesion.canchas?.nombre ?? ''} + ${sesion._canchaPareja}`
        : sesion.canchas?.nombre ?? null,
      sesion.horario_compartido_con_equipo ?? null
    )

    const contextoCancelacion = {
      equipoNombre: sesion.equipos?.nombre ?? '—',
      pabellonNombre: sesion.canchas?.pabellones?.nombre ?? null,
      canchaNombre: sesion.canchas?.nombre ?? null,
      fechaHora: sesion.fecha_hora,
      duracionMinutos: sesion.duracion_minutos ?? null,
    }

    const notaExtra =
      esComoSegundo || laHeCedido || laEstoyCubriendo || esTemporal ? (
        <>
          {esComoSegundo && (
            <p className="inline-block rounded-full px-2.5 py-0.5 text-xs bg-line/40 text-text-secondary">
              Lleva: {sesion.entrenador_real?.nombre ?? '—'}
            </p>
          )}
          {laHeCedido && (
            <p className="inline-block rounded-full px-2.5 py-0.5 text-xs bg-competicion/20 text-ink">
              Reasignado a {sesion.entrenador_real?.nombre ?? 'otra persona'}
            </p>
          )}
          {laEstoyCubriendo && (
            <p className="inline-block rounded-full px-2.5 py-0.5 text-xs bg-competicion/20 text-ink">
              Sustituyes a {sesion.entrenador_asignado?.nombre ?? 'otro entrenador'}
            </p>
          )}
          {esTemporal && !laHeCedido && !laEstoyCubriendo && (
            <p className="inline-block rounded-full px-2.5 py-0.5 text-xs bg-line/40 text-text-secondary">
              Entrenador temporal
            </p>
          )}
        </>
      ) : undefined

    return {
      id: esComoSegundo ? `segundo-${sesion.id}` : sesion.id,
      href: cancelada ? undefined : `/entrenador/sesion/${sesion.id}`,
      tipoEtiqueta: 'Entrenamiento',
      horaInicio: horaMadrid(inicio),
      horaFin: horaMadrid(fin),
      equipoNombre: sesion.equipos?.nombre ?? '—',
      pabellonNombre: sesion.canchas?.pabellones?.nombre ?? null,
      canchaNombre,
      entrenadorEtiqueta: `Entrenador: ${nombreEntrenadorReal}`,
      contenidoExtra: notaExtra,
      estadoBadge: <StatusBadge label={badge.texto} tono={badge.tono} solido />,
      colorBorde: coloresTipoLiga(sesion.equipos?.tipo_liga ?? null).borde,
      esPuntual: !sesion.horario_planificado_id,
      cancelada,
      motivoCancelacion: cancelada ? etiquetaMotivoCancelacion(sesion.motivo_cancelacion) : null,
      // Las sesiones como segundo entrenador no las lleva este usuario:
      // solo consulta, igual que en la sección "Como segundo entrenador"
      // anterior al rediseño.
      acciones: esComoSegundo || terminado ? undefined : cancelada ? (
        <BotonDeshacerCancelacion sesionId={sesion.id} contexto={contextoCancelacion} />
      ) : !finalizada ? (
        <BotonCancelarCuadrante objetivo={{ modo: 'sesion', sesionId: sesion.id }} contexto={contextoCancelacion} />
      ) : undefined,
    }
  }

  // Issue #347: un partido de hoy va en la misma línea de tiempo que los
  // entrenamientos, llevando a `/entrenador/partido/[id]`. Sin fusión
  // (issue #259: exclusiva de sesiones). El dato no trae hora de fin: inicio
  // y fin coinciden, igual que antes del rediseño. Feature #587: mismas
  // pastillas de reasignación que las sesiones, y también "como segundo
  // entrenador" (con "Lleva: X"), que en un partido sí se puede abrir — el
  // segundo puede reasignarlo o pedir el aplazamiento. Feature #599: un
  // partido visitante no lleva ahí sino al detalle de partido de Deportista
  // ("Ver", `partidoVisitante`); reasignar/aplazar siguen en Partidos.
  function entradaPartido(partido: PartidoHoyEntrenador, esComoSegundo = false): EntradaHoyEntrenador {
    const cancelado = partido.estado === 'cancelado'
    const hora = horaMadrid(new Date(partido.fecha_hora))
    const etiquetaPartido = [partido.jornada, partido.competicion].filter(Boolean).join(' · ') || 'Partido'
    const responsableNombre = partido.entrenador_real_nombre ?? partido.entrenador_asignado_nombre
    const laHeCedido = !esComoSegundo && !!partido.entrenador_real_id && partido.entrenador_id === usuarioId
    const laEstoyCubriendo = !esComoSegundo && partido.entrenador_real_id === usuarioId

    const notaExtra =
      esComoSegundo || laHeCedido || laEstoyCubriendo ? (
        <>
          {esComoSegundo && (
            <p className="inline-block rounded-full px-2.5 py-0.5 text-xs bg-line/40 text-text-secondary">
              Lleva: {responsableNombre ?? '—'}
            </p>
          )}
          {laHeCedido && (
            <p className="inline-block rounded-full px-2.5 py-0.5 text-xs bg-competicion/20 text-ink">
              Reasignado a {partido.entrenador_real_nombre ?? 'otra persona'}
            </p>
          )}
          {laEstoyCubriendo && (
            <p className="inline-block rounded-full px-2.5 py-0.5 text-xs bg-competicion/20 text-ink">
              Sustituyes a {partido.entrenador_asignado_nombre ?? 'otro entrenador'}
            </p>
          )}
        </>
      ) : undefined

    return {
      id: esComoSegundo ? `segundo-partido-${partido.id}` : `partido-${partido.id}`,
      href: cancelado ? undefined : `/entrenador/partido/${partido.id}`,
      tipoEtiqueta: 'Partido',
      horaInicio: hora,
      horaFin: hora,
      equipoNombre: textoEnfrentamiento({
        equipoNombre: partido.equipo_nombre,
        rival: partido.rival,
        posicionPropia: partido.posicion_propia,
        posicionRival: partido.posicion_rival,
      }),
      pabellonNombre: null,
      canchaNombre:
        textoLugarPartido({ esLocal: partido.es_local, pabellonNombre: partido.pabellon_nombre, canchaNombre: partido.cancha_nombre, lugar: partido.lugar }) ??
        'Visitante',
      entrenadorEtiqueta: etiquetaPartido,
      contenidoExtra: notaExtra,
      estadoBadge: (
        <StatusBadge
          label={ETIQUETA_ESTADO_PARTIDO[partido.estado] ?? partido.estado}
          tono={TONO_ESTADO_PARTIDO[partido.estado] ?? 'neutral'}
          solido
        />
      ),
      colorBorde: coloresTipoLiga(partido.equipo_tipo_liga).borde,
      cancelada: cancelado,
      partidoVisitante: partido.es_local ? undefined : partido.detalle,
      conConvocatoria: partido.entrena_equipo,
      reasignacion:
        partido.es_local || partido.estado === 'finalizado'
          ? undefined
          : { entrenadorAsignadoId: partido.entrenador_id, entrenadorRealId: partido.entrenador_real_id },
    }
  }

  const sesionesComoSegundoAgrupadas = agruparFusionadas(sesionesComoSegundo)
  const totalComoSegundo = sesionesComoSegundoAgrupadas.length + partidosComoSegundo.length

  // Sesiones, partidos y (con `?segundo=1`) sesiones como segundo
  // entrenador, en una única línea de tiempo ordenada por hora.
  const entradasHoy = [
    ...agruparFusionadas(listaAMostrar).map((sesion) => ({ fechaHora: sesion.fecha_hora, entrada: entradaSesion(sesion) })),
    ...partidosHoy.map((partido) => ({ fechaHora: partido.fecha_hora, entrada: entradaPartido(partido) })),
    ...(mostrarSegundo
      ? [
          ...sesionesComoSegundoAgrupadas.map((sesion) => ({ fechaHora: sesion.fecha_hora, entrada: entradaSesion(sesion, true) })),
          ...partidosComoSegundo.map((partido) => ({ fechaHora: partido.fecha_hora, entrada: entradaPartido(partido, true) })),
        ]
      : []),
  ]
    .sort((a, b) => new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime())
    .map((item) => item.entrada)

  // Feature #599: el selector de reasignar del detalle de un visitante solo
  // hace falta si hay alguno que todavía se pueda reasignar.
  const hayVisitanteReasignable = entradasHoy.some((e) => e.reasignacion && !e.cancelada)
  const entrenadores = hayVisitanteReasignable
    ? (
        await conTransaccion(
          (client) => client.query<{ id: string; nombre: string }>('select * from entrenadores_activos()'),
          usuarioId
        )
      ).rows
    : []

  const hrefHoy = (todas: boolean, segundo: boolean) => {
    const params = [todas && 'todas=1', segundo && 'segundo=1'].filter(Boolean).join('&')
    return params ? `/entrenador?${params}` : '/entrenador'
  }
  const claseEnlacePie = 'text-xs text-text-secondary hover:underline'
  // Feature #587: el enlace nombra los partidos solo si hay alguno.
  const textoComoSegundo = partidosComoSegundo.length > 0 ? 'entrenamientos y partidos' : 'entrenamientos'

  const pieHoy =
    hayOcultosHoy || mostrarTodas || mostrarSegundo || totalComoSegundo > 0 ? (
      <>
        {!mostrarTodas && hayOcultosHoy && (
          <Link href={hrefHoy(true, mostrarSegundo)} className={claseEnlacePie}>
            Ver todo lo de hoy (incluidos los finalizados)
          </Link>
        )}
        {mostrarTodas && (
          <Link href={hrefHoy(false, mostrarSegundo)} className={claseEnlacePie}>
            Ver solo pendientes
          </Link>
        )}
        {!mostrarSegundo && totalComoSegundo > 0 && (
          <Link href={hrefHoy(mostrarTodas, true)} className="text-sm font-medium text-club hover:underline">
            Ver también tus {textoComoSegundo} como segundo entrenador ({totalComoSegundo})
          </Link>
        )}
        {mostrarSegundo && (
          <Link href={hrefHoy(mostrarTodas, false)} className={claseEnlacePie}>
            Ocultar tus {textoComoSegundo} como segundo entrenador
          </Link>
        )}
      </>
    ) : undefined

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        titulo="Hoy"
        subtitulo="Tus entrenamientos y partidos de hoy"
        tamanoTitulo="h3"
        tipografiaTitulo="texto"
        sinSeparador
        icono={<CalendarDays size={36} className="text-club" aria-hidden="true" />}
        acciones={
          <div className="text-right">
            <p className="flex items-center justify-end gap-2 font-body text-sm font-medium text-ink">
              <CalendarDays size={20} strokeWidth={1.75} className="text-club" aria-hidden="true" />
              {fechaCapitalizada}
            </p>
            {temporadaNombre && <p className="mt-1 font-body text-xs text-club">Temporada {temporadaNombre}</p>}
          </div>
        }
      />

      <AvisoCierresPendientes cierres={cierresPendientes} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 xl:col-span-2">
          <BloqueHoyEntrenador
            entradas={entradasHoy}
            pie={pieHoy}
            onCargarConvocatoria={cargarConvocatoriaPartido}
            onGuardarConvocatoria={guardarConvocatoriaPartidoEntrenador}
            onBuscarOtrosEquiposConvocatoria={cargarConvocablesOtrosEquipos}
            entrenadores={entrenadores}
          />
          <BloqueEquiposEntrenador
            equipos={dashboard.equipos}
            resumenAsistencia={dashboard.resumenAsistencia}
            clasificaciones={dashboard.clasificaciones}
            resultados={dashboard.resultados}
            onCargarDetalle={cargarDetalleEquipoEntrenador}
            onCargarAsistenciaEvento={cargarAsistenciaEventoEntrenador}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <MensajeEntrenadorEditable equipos={equiposMensaje} comunicados={comunicados} onGuardar={guardarMensajeMultiequipo} />
          {/* /admin/operaciones es solo de admin hoy: se enlaza igual, por
              decisión explícita del usuario, hasta el rediseño de su
              visibilidad (docs/DESIGN.md §"BloqueOperacionesAvisos"). */}
          <BloqueOperacionesAvisos hrefOperaciones="/admin/operaciones" />
          <ProximosPartidosEntrenador
            partidos={dashboard.proximosPartidos}
            onCargarConvocatoria={cargarConvocatoriaPartido}
            onGuardarConvocatoria={guardarConvocatoriaPartidoEntrenador}
            onBuscarOtrosEquiposConvocatoria={cargarConvocablesOtrosEquipos}
          />
          <div className="flex flex-1 flex-col [&>*]:flex-1">
            <UltimosResultadosEntrenador partidos={dashboard.proximosPartidos} />
          </div>
        </div>
      </div>

      <MiSemanaEntrenador semana={dashboard.miSemana} onCargarSemana={cargarMiSemanaEntrenador} />
    </div>
  )
}

import { redirect } from 'next/navigation'
import Link from 'next/link'
import { CalendarDays } from 'lucide-react'
import { obtenerDashboardEntrenador } from '@/lib/entrenador/obtenerDashboardEntrenador'
import { obtenerComunicadosVigentesEntrenador, obtenerEquiposEntrenador } from '@/lib/entrenador/gestionarMensajeEquipo'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerEntrenadoresActivos } from '@/lib/entrenador/listaEntrenadores'
import { conLecturasAgrupadas, conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerNombreTemporadaActiva } from '@/lib/temporadaActiva'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import PageHeader from '@/components/ui/PageHeader'
import BloqueHoyEntrenador from '@/components/entrenador/BloqueHoyEntrenador'
import MensajeEntrenadorEditable from '@/components/entrenador/MensajeEntrenadorEditable'
import BloqueOperacionesAvisos from '@/components/entrenador/BloqueOperacionesAvisos'
import BloqueEquiposEntrenador from '@/components/entrenador/BloqueEquiposEntrenador'
import ProximosPartidosEntrenador from '@/components/entrenador/ProximosPartidosEntrenador'
import UltimosResultadosEntrenador from '@/components/entrenador/UltimosResultadosEntrenador'
import MiSemanaEntrenador from '@/components/entrenador/MiSemanaEntrenador'
import AvisoCierresPendientes from '@/components/pabellones/AvisoCierresPendientes'
import { cierresPendientesDeUsuario } from '@/lib/pabellones/cierrePabellon'
import { agruparFusionadas, entradaPartido, entradaSesion } from './entradasHoyEntrenador'
import {
  cargarAsistenciaEventoEntrenador,
  cargarConvocatoriaPartido,
  cargarConvocablesOtrosEquipos,
  cargarDetalleEquipoEntrenador,
  cargarMiSemanaEntrenador,
  guardarConvocatoriaPartidoEntrenador,
} from './actions'
import { guardarMensajeMultiequipo } from './mensaje/actions'
import { fechaLargaDeDia } from '@/lib/formatoFecha'
import { obtenerZonaClub } from '@/lib/club'
import { exigirPermiso } from '@/lib/auth/permisos'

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

  const contexto = { usuarioId, zona }
  const sesionesComoSegundoAgrupadas = agruparFusionadas(sesionesComoSegundo)
  const totalComoSegundo = sesionesComoSegundoAgrupadas.length + partidosComoSegundo.length

  // Sesiones, partidos y (con `?segundo=1`) sesiones como segundo
  // entrenador, en una única línea de tiempo ordenada por hora.
  const entradasHoy = [
    ...agruparFusionadas(listaAMostrar).map((sesion) => ({ fechaHora: sesion.fecha_hora, entrada: entradaSesion(sesion, contexto) })),
    ...partidosHoy.map((partido) => ({ fechaHora: partido.fecha_hora, entrada: entradaPartido(partido, contexto) })),
    ...(mostrarSegundo
      ? [
          ...sesionesComoSegundoAgrupadas.map((sesion) => ({ fechaHora: sesion.fecha_hora, entrada: entradaSesion(sesion, contexto, true) })),
          ...partidosComoSegundo.map((partido) => ({ fechaHora: partido.fecha_hora, entrada: entradaPartido(partido, contexto, true) })),
        ]
      : []),
  ]
    .sort((a, b) => new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime())
    .map((item) => item.entrada)

  // Feature #599: el selector de reasignar del detalle de un visitante solo
  // hace falta si hay alguno que todavía se pueda reasignar.
  const hayVisitanteReasignable = entradasHoy.some((e) => e.reasignacion && !e.cancelada)
  const entrenadores = hayVisitanteReasignable ? await conTransaccion(obtenerEntrenadoresActivos, usuarioId) : []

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

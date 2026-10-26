'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import FilterBar, { CampoFilterBar } from '@/components/ui/FilterBar'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { useConfirmacion } from '@/components/ui/ModalConfirmacion'
import DetalleProximoPartidoModal from '@/components/deportista/DetalleProximoPartidoModal'
import DetallePartidoJugadoModal from '@/components/deportista/DetallePartidoJugadoModal'
import { puedeActualizarResultadoPartido } from '@/lib/partidos/puedeActualizarResultadoPartido'
import { guardarIntervaloPreferido, type IntervaloPartidos } from '@/lib/partidos/intervaloPartidos'
import { compararJornadas, jornadaActual, jornadasDePartidos, jornadasVecinas } from '@/lib/partidos/jornadaPartidos'
import { puedeGuardarEnCalendario } from '@/lib/partidos/eventoCalendario'
import { TODOS, coincideFiltros, hrefPartidos, opcionesFiltrosPartidos, partidoEditableDe } from '@/lib/partidos/filtrosPartidos'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import type { EntrenadorFiltroPartidos, EquipoFiltroPartidos, PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import type { ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'
import type { AccionesGestionPartidos, OpcionesGestionPartidos, PartidoEditable } from '@/lib/partidos/gestionPartidos'
import PanelClasificacionPartidos from './PanelClasificacionPartidos'
import FiltrosPartidosMovil from './FiltrosPartidosMovil'
import ModalPartido from './ModalPartido'
import GuardarEnCalendario from './GuardarEnCalendario'
import { construirNavegacionPeriodo, PeriodoMovil, SelectorPeriodo } from './PeriodoPartidos'
import SeccionListaPartidos from './SeccionListaPartidos'
import { useZonaClub } from '@/components/ProveedorZonaClub'

/** Filas que se pintan de entrada y que añade cada "Mostrar más" (una temporada entera son cientos). */
const MENSAJE_SUSTITUIR_RESULTADO_MANUAL =
  'Este partido tiene un resultado puesto a mano. Se descartará y se aplicará el que publique la federación, aunque sea el que motivó la corrección.'

const FILAS_POR_TANDA = 30

type PartidosExplorerProps = {
  /**
   * `'admin'` (feature #632): filtro "Entrenador", "Actualizar resultado" y
   * detalle de un partido pendiente en el modal de Deportista.
   * `'entrenador'` (feature #704): un partido pendiente abre
   * `/entrenador/partido/[id]` (balones, reasignar, aplazar, incidencia).
   * `'publico'` (feature #728, web pública sin usuario): como Entrenador
   * (sin filtro "Entrenador" ni "Actualizar resultado"), pero un partido
   * pendiente abre su detalle de solo lectura, como en Admin.
   */
  modo: 'admin' | 'entrenador' | 'publico'
  /**
   * "Actualizar resultado" (Admin) — `actualizarResultadoPartidoAction`.
   * Por prop y no importada aquí (feature #728): una Server Action impide
   * la exportación estática de la web pública, que también usa este
   * componente.
   */
  actualizarResultado?: (partidoId: string) => Promise<{ ok: true } | { ok: false; error: string; enlace?: string }>
  /**
   * Feature #755 (solo `'admin'`): «Gestionar partido» en el detalle abre
   * `ModalPartido` (editar y cambiar de estado). Las Server Actions llegan
   * por prop por lo mismo que `actualizarResultado`. Solo en los partidos
   * de un equipo de `opciones.equipos` (temporada activa y abierta).
   */
  gestion?: { acciones: AccionesGestionPartidos; opciones: OpcionesGestionPartidos }
  /** Ruta de la pantalla, base de los enlaces de intervalo y filtros en la URL. */
  ruta: string
  partidos: PartidoAdmin[]
  equipos: EquipoFiltroPartidos[]
  /** Opciones del filtro "Entrenador" (feature #636), solo en `'admin'`. */
  entrenadores: EntrenadorFiltroPartidos[]
  /** Clasificaciones de la columna derecha (`PanelClasificacionPartidos`). */
  clasificaciones: ClasificacionDeEquipo[]
  /** Equipos de esas clasificaciones (nombre para el selector y el rótulo). */
  equiposClasificacion: { id: string; nombre: string }[]
  /** "Ver clasificación completa" de la columna derecha (Admin). */
  hrefClasificacionCompleta?: string
  intervalo: IntervaloPartidos
  /** Semana/mes: texto del selector `‹ Hoy ›` e inicio (YYYY-MM-DD) del intervalo anterior/siguiente. Temporada y Jornada: `null`. */
  navegacion: { rangoTexto: string; inicioAnterior: string; inicioSiguiente: string } | null
  /** Nombre de la temporada activa (intervalos "Temporada" y "Jornada"), `null` si no hay ninguna. */
  temporadaNombre: string | null
  /**
   * Filtros de la URL. `jugados` (feature #807): `'mostrar'` si se ha
   * desmarcado «Ocultar partidos jugados»; cualquier otro valor la deja
   * marcada, como al entrar.
   */
  filtrosIniciales: { equipo: string; jornada: string; sede: string; entrenador: string; jugados?: string }
  /** Feature #807: nombre del club, en la descripción del evento de «Guardar en calendario». */
  nombreClub?: string
}

/**
 * Módulo Partidos (feature #632 en Admin; feature #704, épica #703, en
 * Entrenador · mockup `docs/mockups/matches/Partidos_Entrenador_Desktop.png`):
 * una vista general con todos los partidos del intervalo, disputados y
 * pendientes juntos, por fecha ascendente, y la clasificación a la derecha.
 *
 * El intervalo (Semana/Mes/Temporada + `‹ Hoy ›`; Mes por defecto, feature
 * #758) va en la URL y lo resuelve el servidor (`?intervalo=…&inicio=…`); cambiarlo vuelve a cargar los
 * datos. Equipo, jornada, sede (local/visitante) y, en Admin, entrenador
 * responsable (feature #636) se filtran aquí y se guardan en la URL
 * (`history.replaceState`, sin recargar), así se conservan al cambiar de
 * semana, mes o intervalo. El filtro "Equipo" decide también la
 * clasificación de la derecha. Si el intervalo tiene partidos pero los
 * filtros los ocultan todos, "Demasiados filtros" con "Quitar filtros"
 * (feature #758).
 *
 * Cada fila (`FilaPartidoModulo`) abre, si el partido ya se disputó, el
 * detalle con el resultado (`DetallePartidoJugadoModal`); si no, el detalle
 * de un partido pendiente de cada rol (ver `modo`). "Actualizar resultado"
 * (Admin) usa la misma condición y Server Action que "Hoy en el club" (#620).
 *
 * Feature #755 (Admin): el detalle lleva «Gestionar partido», que abre
 * `ModalPartido` para editarlo o cambiar su estado (ver `gestion`).
 *
 * En móvil (feature #741), en vez de la `FilterBar`, `FiltrosPartidosMovil`:
 * barra plegada "Filtros (n)" con los filtros en un panel, que se aplican
 * de una vez con "Aplicar"; el periodo y su navegación van fuera del panel,
 * bajo la barra (`PeriodoMovil`, feature #810).
 */
export default function PartidosExplorer({
  modo,
  actualizarResultado: actualizarResultadoAccion,
  gestion,
  ruta,
  partidos,
  equipos,
  entrenadores,
  clasificaciones,
  equiposClasificacion,
  hrefClasificacionCompleta,
  intervalo,
  navegacion,
  temporadaNombre,
  filtrosIniciales,
  nombreClub,
}: PartidosExplorerProps) {
  const zona = useZonaClub()
  const router = useRouter()
  const [filtros, setFiltros] = useState<Record<string, string>>(filtrosIniciales)
  const [partidoAbierto, setPartidoAbierto] = useState<PartidoAdmin | null>(null)
  const [partidoGestionado, setPartidoGestionado] = useState<PartidoEditable | null>(null)
  const [actualizandoId, setActualizandoId] = useState<string | null>(null)
  const [errorActualizar, setErrorActualizar] = useState<{ texto: string; enlace?: string } | null>(null)
  const { confirmar, modal: modalConfirmacion } = useConfirmacion()
  const [filasVisibles, setFilasVisibles] = useState(FILAS_POR_TANDA)
  const [mostrarJugados, setMostrarJugados] = useState(filtrosIniciales.jugados === 'mostrar')
  const esAdmin = modo === 'admin'
  const idsFiltro = esAdmin ? (['equipo', 'jornada', 'sede', 'entrenador'] as const) : (['equipo', 'jornada', 'sede'] as const)

  const enJornada = intervalo === 'jornada'

  function href(
    cambios: { intervalo?: IntervaloPartidos; inicio?: string | null },
    valores: Record<string, string> = filtros,
    jugados: boolean = mostrarJugados
  ): string {
    return hrefPartidos({ ruta, intervalo, idsFiltro, valores, jugados, cambios })
  }

  /**
   * Otro periodo (feature #807): se recuerda en el navegador y, al salir de
   * Jornada, el filtro Jornada reaparece en «Todas»; al entrar, la jornada
   * elegida en el filtro (si la hay) es la que se ve.
   */
  function cambiarIntervalo(nuevo: IntervaloPartidos, inicio: string | null = null, valores: Record<string, string> = filtros) {
    guardarIntervaloPreferido(nuevo)
    const conJornada = enJornada && nuevo !== 'jornada' ? { ...valores, jornada: TODOS } : valores
    router.push(href({ intervalo: nuevo, inicio }, conJornada))
  }

  function cambiarJugados(mostrar: boolean) {
    setMostrarJugados(mostrar)
    setFilasVisibles(FILAS_POR_TANDA)
    const inicio = new URLSearchParams(window.location.search).get('inicio')
    window.history.replaceState(null, '', href({ inicio }, filtros, mostrar))
  }

  function cambiarFiltro(id: string, valor: string) {
    aplicarFiltros({ ...filtros, [id]: valor })
  }

  function aplicarFiltros(cambios: Record<string, string>) {
    // Sobre los actuales: quien solo trae los filtros visibles (fuera de
    // Admin, sin "Entrenador") no deja ninguno sin valor, que lo ocultaría todo.
    const nuevos = { ...filtros, ...cambios }
    setFiltros(nuevos)
    setFilasVisibles(FILAS_POR_TANDA)
    const inicio = new URLSearchParams(window.location.search).get('inicio')
    window.history.replaceState(null, '', href({ inicio }, nuevos))
  }

  async function actualizarResultado(partido: PartidoAdmin) {
    // Feature #1022: pedir el oficial de un partido con resultado manual lo descarta.
    if (partido.resultadoManual && !(await confirmar({ titulo: 'Actualizar resultado', mensaje: MENSAJE_SUSTITUIR_RESULTADO_MANUAL, accion: 'Actualizar', tono: 'club' }))) return
    const partidoId = partido.id
    setActualizandoId(partidoId)
    setErrorActualizar(null)
    const resultado = await actualizarResultadoAccion!(partidoId)
    setActualizandoId(null)

    if (!resultado.ok) {
      setErrorActualizar({ texto: resultado.error, enlace: resultado.enlace })
      return
    }
  }

  function abrir(partido: PartidoAdmin) {
    if (partido.estado !== 'finalizado' && modo === 'entrenador') {
      router.push(`/entrenador/partido/${partido.id}`)
      return
    }
    setPartidoAbierto(partido)
  }

  function pieGestion(partido: PartidoAdmin) {
    const datos = partidoEditableDe(partido, esAdmin, gestion?.opciones)
    if (!datos) return undefined
    return (
      <>
        <hr className="my-4 border-line" />
        <div className="flex justify-end">
          <SecondaryButton
            type="button"
            onClick={() => {
              setPartidoAbierto(null)
              setPartidoGestionado(datos)
            }}
          >
            Gestionar partido
          </SecondaryButton>
        </div>
      </>
    )
  }

  const jornadas = useMemo(() => {
    const valores = new Set(jornadasDePartidos(partidos))
    if (filtros.jornada !== TODOS) valores.add(filtros.jornada)
    return [...valores].sort(compararJornadas)
  }, [partidos, filtros.jornada])

  // Periodo Jornada (feature #807): se navega por las jornadas de los
  // partidos con los demás filtros; sin una elegida, la del próximo
  // partido pendiente (`jornadaActual`).
  const navegacionJornada = useMemo(() => {
    if (!enJornada) return null
    const base = partidos.filter((p) => coincideFiltros(p, { ...filtros, jornada: TODOS }))
    const lista = jornadasDePartidos(base)
    const actual = jornadaActual(base, fechaHoyEnZonaClub(zona).fechaISO, zona)
    const vista = filtros.jornada === TODOS ? actual : filtros.jornada
    return { lista, actual, vista, ...jornadasVecinas(lista, vista) }
  }, [enJornada, partidos, filtros, zona])

  const partidosFiltrados = useMemo(() => {
    // Con Jornada y ninguna jornada en la temporada, ningún partido (no todos).
    const efectivos = navegacionJornada ? { ...filtros, jornada: navegacionJornada.vista ?? '' } : filtros
    return partidos
      .filter((p) => coincideFiltros(p, efectivos))
      .sort((a, b) => new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime())
  }, [partidos, filtros, navegacionJornada])
  // Feature #807: «Ocultar partidos jugados» (marcada al entrar) quita los finalizados.
  const partidosVisibles = useMemo(
    () => (mostrarJugados ? partidosFiltrados : partidosFiltrados.filter((p) => p.estado !== 'finalizado')),
    [partidosFiltrados, mostrarJugados]
  )
  // Feature #799: casilla de posición en todas las filas si alguna la tiene, para que los equipos queden alineados.
  const conPosicion = partidosVisibles.some((p) => p.posicionPropia != null || p.posicionRival != null)

  const filtrosConJornada = opcionesFiltrosPartidos({ equipos, entrenadores, jornadas, filtros, esAdmin })
  // Con el periodo Jornada, la jornada se elige en `‹ Jornada N ›`, no en el desplegable (feature #807).
  const filtrosBarra = enJornada ? filtrosConJornada.filter((f) => f.id !== 'jornada') : filtrosConJornada

  /**
   * Hueco de acciones de cada fila: «Guardar en calendario» antes de que
   * empiece (feature #807, todos los modos) o, en Admin, «Actualizar
   * resultado» después — nunca los dos a la vez.
   */
  function accionesFila(partido: PartidoAdmin) {
    if (puedeGuardarEnCalendario(partido)) {
      return <GuardarEnCalendario variante="icono" partido={{ ...partido, nombreClub, competicion: partido.competicionEtiqueta }} />
    }
    if (!esAdmin || !actualizarResultadoAccion || !puedeActualizarResultadoPartido(partido, partido.resultadoSincronizable)) return undefined
    const actualizando = actualizandoId === partido.id
    return (
      <button
        type="button"
        onClick={() => actualizarResultado(partido)}
        disabled={actualizando}
        className="flex h-11 w-11 items-center justify-center rounded-lg text-text-secondary hover:bg-marfil hover:text-club disabled:opacity-50"
        aria-label="Actualizar resultado"
        title="Actualizar resultado"
      >
        <RefreshCw size={16} strokeWidth={1.75} className={actualizando ? 'animate-spin' : ''} aria-hidden="true" />
      </button>
    )
  }

  const sinTemporada = (intervalo === 'temporada' || enJornada) && !temporadaNombre

  const periodo = construirNavegacionPeriodo({
    intervalo,
    navegacion,
    navegacionJornada,
    temporadaNombre,
    href,
    cambiarJornada: (jornada) => cambiarFiltro('jornada', jornada),
  })

  return (
    <div className="flex flex-col gap-6">
      <div className="hidden md:block">
        <FilterBar
          inicio={
            <>
              <SelectorPeriodo intervalo={intervalo} onCambiar={(nuevo) => cambiarIntervalo(nuevo)} />
              {periodo && (
                <CampoFilterBar etiqueta={periodo.etiqueta} accion={periodo.hoy?.('font-body text-xs font-medium text-club hover:underline')}>
                  {periodo.campo(false)}
                </CampoFilterBar>
              )}
            </>
          }
          filtros={sinTemporada ? [] : filtrosBarra}
          valores={filtros}
          onCambiar={cambiarFiltro}
          resultados={sinTemporada ? undefined : partidosVisibles.length}
        />
      </div>

      <div className="md:hidden">
        <FiltrosPartidosMovil
          intervalo={intervalo}
          periodo={<PeriodoMovil intervalo={intervalo} onCambiar={(nuevo) => cambiarIntervalo(nuevo)} periodo={periodo} />}
          filtros={sinTemporada ? [] : filtrosConJornada}
          valores={filtros}
          resultados={sinTemporada ? undefined : partidosVisibles.length}
          onAplicar={aplicarFiltros}
        />
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <SeccionListaPartidos
          total={partidos.length}
          filtrados={partidosFiltrados.length}
          visibles={partidosVisibles}
          filasVisibles={filasVisibles}
          sinTemporada={sinTemporada}
          mostrarJugados={mostrarJugados}
          conPosicion={conPosicion}
          errorActualizar={errorActualizar}
          onCambiarJugados={cambiarJugados}
          onQuitarFiltros={() => aplicarFiltros(Object.fromEntries(idsFiltro.map((id) => [id, TODOS])))}
          onMostrarMas={() => setFilasVisibles((n) => n + FILAS_POR_TANDA)}
          onAbrir={abrir}
          accionesFila={accionesFila}
        />

        <PanelClasificacionPartidos
          clasificaciones={clasificaciones}
          equipos={equiposClasificacion}
          equipoFiltrado={filtros.equipo === TODOS ? null : filtros.equipo}
          hrefCompleta={hrefClasificacionCompleta}
        />
      </div>

      {partidoAbierto &&
        (partidoAbierto.estado === 'finalizado' ? (
          <DetallePartidoJugadoModal partido={partidoAbierto} onCerrar={() => setPartidoAbierto(null)} pie={pieGestion(partidoAbierto)} />
        ) : (
          <DetalleProximoPartidoModal
            partido={partidoAbierto}
            onCerrar={() => setPartidoAbierto(null)}
            sinAsistencia
            pie={pieGestion(partidoAbierto)}
            conCalendario={puedeGuardarEnCalendario(partidoAbierto)}
            nombreClub={nombreClub}
          />
        ))}

      {modalConfirmacion}

      {partidoGestionado && gestion && (
        <ModalPartido
          partido={partidoGestionado}
          acciones={gestion.acciones}
          equipos={gestion.opciones.equipos}
          entrenadores={gestion.opciones.entrenadores}
          pabellones={gestion.opciones.pabellones}
          onCerrar={() => setPartidoGestionado(null)}
          onGuardado={() => {
            setPartidoGestionado(null)
          }}
        />
      )}
    </div>
  )
}
